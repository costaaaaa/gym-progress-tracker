<?php
/**
 * Correzione di una serie di un allenamento già salvato (peso, ripetizioni, tecnica).
 *
 * Ingresso (JSON): set_id, weight (kg), reps, intensity_technique (facoltativa; vuota o assente = nessuna).
 * Si cambiano solo questi tre valori: esercizio, numero della serie, riscaldamento e secondi dall'inizio restano.
 * Una serie di riscaldamento non ha tecnica: quella mandata si ignora.
 * Il tonnellaggio a vita (gym_user_gamification.lifetime_volume_kg) si sposta della differenza di volume della
 * serie; punti, livelli, premi, streak e traguardi già assegnati non si toccano.
 */
include_once '../../config/cors_headers.php';
include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../config/rate_limiter.php';
require_once '../../lib/id_rules.php';
require_once '../../lib/workout_gamification.php';
require_once '../../lib/workout_set_rules.php';

// Valori di una serie come si confrontano. Come scrive il salvataggio (WorkoutSet::create): peso a due decimali, ripetizioni
// come testo tagliato, tecnica tagliata. Qui ripetizioni intere e tecnica si riducono alla stessa forma: "05" e "5" sono le stesse
// ripetizioni; tecnica NULL, vuota o di soli spazi (il salvataggio la scrive "") sono la stessa cosa. Ripetizioni non intere
// ("8-10", salvate da client vecchi) restano com'è: mandare un intero è sempre un cambiamento.
function set_state($weight, $reps, $technique): array
{
    $reps = trim((string) $reps);
    if (preg_match('/^\d+$/', $reps)) $reps = (string) (int) $reps;
    $technique = $technique === null ? '' : trim((string) $technique);
    return [number_format((float) $weight, 2, '.', ''), $reps, $technique === '' ? null : $technique];
}

// Serie con il suo allenamento, se è dell'utente; $lock = FOR UPDATE sulla sola serie
function find_user_set(PDO $db, int $user_id, int $set_id, bool $lock): ?array
{
    $stmt = $db->prepare(
        "SELECT ws.id, ws.set_number, ws.weight, ws.reps, ws.intensity_technique, ws.is_warmup, ws.seconds_from_start
         FROM gym_workout_sets ws
         JOIN gym_workout_history wh ON wh.id = ws.workout_history_id
         WHERE ws.id = ? AND wh.user_id = ?" . ($lock ? " FOR UPDATE OF ws" : "")
    );
    $stmt->execute([$set_id, $user_id]);
    return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
}

function set_not_found(): void
{
    api_error(404, 'not_found', t_server('history.set_not_yours'));
}

// Risposta di successo: la serie com'è ora e il tonnellaggio a vita
function set_updated_response(array $set, float $lifetime_volume): void
{
    api_json_response([
        'success' => true,
        'message' => t_server('history.set_updated'),
        'set' => workout_set_payload($set),
        'lifetime_volume_kg' => $lifetime_volume,
    ]);
}

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

$data = json_decode(file_get_contents("php://input"));
if (!is_object($data)) {
    api_error(400, 'missing_data', t_server('history.set_invalid'));
}

$set_id = parse_positive_id($data->set_id ?? null);
if ($set_id === null) {
    api_error(400, 'invalid_set', t_server('history.set_invalid'));
}
// Peso e ripetizioni: le regole del salvataggio (lib/workout_set_rules.php)
$weight_error = workout_weight_error($db, $user_id, $data->weight ?? null);
if ($weight_error !== null) {
    api_error(400, 'invalid_weight', $weight_error);
}
$reps_error = workout_reps_error($data->reps ?? null);
if ($reps_error !== null) {
    api_error(400, 'invalid_reps', $reps_error);
}
if (!free_text_ok($data, 'intensity_technique')) {
    api_error(400, 'invalid_technique', t_server('history.set_technique_invalid'));
}

$new_weight = round((float) $data->weight, 2);
$new_reps = (string) (int) $data->reps;
$new_technique = isset($data->intensity_technique) ? trim($data->intensity_technique) : '';

// Valori nuovi di una serie: il riscaldamento non ha tecnica
$new_state_for = function (array $set) use ($new_weight, $new_reps, $new_technique): array {
    return set_state($new_weight, $new_reps, $set['is_warmup'] ? null : $new_technique);
};

try {
    // Prima lettura, senza blocchi: la serie c'è ed è dell'utente? cambia qualcosa? Una correzione che non
    // cambia niente non scrive e non conta nel limite di frequenza.
    $set = find_user_set($db, $user_id, $set_id, false);
    if ($set === null) set_not_found();
    $unchanged = function (array $set) use ($new_state_for): bool {
        return set_state($set['weight'], $set['reps'], $set['intensity_technique']) === $new_state_for($set);
    };
    if ($unchanged($set)) {
        $stmt = $db->prepare("SELECT lifetime_volume_kg FROM gym_user_gamification WHERE user_id = ?");
        $stmt->execute([$user_id]);
        set_updated_response($set, (float) $stmt->fetchColumn());
    }

    // Il limite non conta le richieste rifiutate ai controlli iniziali (400, 404) né le correzioni identiche; conta tutto quello
    // che arriva alla transazione (anche una richiesta che poi trova la serie sparita, o che non scrive perché un'altra uguale è
    // arrivata prima). Si conta qui, dopo il controllo senza blocchi e prima della transazione, come nel salvataggio
    enforce_rate_limit($db, 'set_correct_user', 'workout:setfix:user:' . $user_id);

    $db->beginTransaction();
    try {
        // Stesso ordine di undo_workout_gamification e update_date.php: prima la riga di gamification, poi la serie
        $gam_row = lock_gamification_row($db, $user_id);
        $set = find_user_set($db, $user_id, $set_id, true);
        if ($set === null) {
            // Cancellata nel frattempo dall'eliminazione dell'allenamento
            $db->rollBack();
            set_not_found();
        }
        $volume = (float) $gam_row['lifetime_volume_kg'];
        // Riletta sotto lock: una correzione contemporanea identica trova la serie già cambiata e non
        // conta due volte la differenza
        if (!$unchanged($set)) {
            $is_warmup = (bool) $set['is_warmup'];
            $technique = $is_warmup || $new_technique === '' ? null : $new_technique;
            $volume_before = workout_set_volume($set['weight'], $set['reps'], $is_warmup);
            $volume_after = workout_set_volume($new_weight, $new_reps, $is_warmup);
            $db->prepare("UPDATE gym_workout_sets SET weight = ?, reps = ?, intensity_technique = ? WHERE id = ?")
                ->execute([$new_weight, $new_reps, $technique, $set_id]);
            $volume = max(0.0, round($volume + $volume_after - $volume_before, 2));
            $db->prepare("UPDATE gym_user_gamification SET lifetime_volume_kg = ? WHERE user_id = ?")
                ->execute([$volume, $user_id]);
            $set = find_user_set($db, $user_id, $set_id, false);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
} catch (Throwable $e) {
    error_log("update_set.php: " . $e->getMessage());
    api_error(503, 'update_failed', t_server('history.set_update_failed'));
}

set_updated_response($set, $volume);
