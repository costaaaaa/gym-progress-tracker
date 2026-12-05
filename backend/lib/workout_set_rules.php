<?php
// Regole di una serie di allenamento: limiti di peso e ripetizioni (uguali nel salvataggio e nella correzione di
// una serie già salvata), come si confrontano i valori di una serie (update_set.php, reinvio di record_workout.php),
// volume della serie e forma con cui read.php e update_set.php la mostrano.
require_once __DIR__ . '/gamification_rules.php';

// Messaggio d'errore del peso (kg), o null se è valido: numerico da 0 a 999,99. Peso 0 ammesso (corpo libero,
// macchinari senza carico); oltre i limiti di colonna (decimal(5,2)) il database darebbe un 500 generico.
// Il limite applicato è sempre 999,99 kg; per chi usa le libbre il messaggio lo dice in libbre:
// 2204,5 lb, il quarto di libbra più alto sotto il limite (come maxWeightInUnit in src/utils/weightUnit.js).
function workout_weight_error(PDO $db, int $user_id, $weight): ?string
{
    if (is_numeric($weight) && $weight >= 0 && $weight <= 999.99) return null;
    $unit_stmt = $db->prepare("SELECT weight_unit FROM gym_users WHERE id = ?");
    $unit_stmt->execute([$user_id]);
    return t_server($unit_stmt->fetchColumn() === 'lb' ? 'workout.record_weight_invalid_lb' : 'workout.record_weight_invalid');
}

// Messaggio d'errore delle ripetizioni, o null se valide: intero da 1 a 250, come le controllano le app (un 910
// nato da "9" scritto accanto a "10" falserebbe volume, record e obiettivi).
function workout_reps_error($reps): ?string
{
    if ((is_string($reps) || is_int($reps)) && preg_match('/^\d{1,3}$/', (string) $reps)
        && (int) $reps >= 1 && (int) $reps <= 250) {
        return null;
    }
    return t_server('workout.record_reps_invalid');
}

// Volume (kg) di una serie come lo conta il tonnellaggio: peso × ripetizioni; il riscaldamento e le serie senza
// ripetizioni leggibili valgono 0 (stesse regole di apply_workout_gamification e undo_workout_gamification).
function workout_set_volume($weight, $reps, bool $is_warmup): float
{
    if ($is_warmup) return 0.0;
    $r = parseReps($reps);
    return $r > 0 ? (float) $weight * $r : 0.0;
}

// Valori di una serie come si confrontano. Come scrive il salvataggio (WorkoutSet::create): peso a due decimali, ripetizioni
// come testo tagliato, tecnica tagliata. Qui ripetizioni intere e tecnica si riducono alla stessa forma: "05" e "5" sono le stesse
// ripetizioni; tecnica NULL, vuota o di soli spazi (il salvataggio la scrive "") sono la stessa cosa. Ripetizioni non intere
// ("8-10", salvate da client vecchi) restano com'è: mandare un intero è sempre un cambiamento.
function workout_set_state($weight, $reps, $technique): array
{
    $reps = trim((string) $reps);
    if (preg_match('/^\d+$/', $reps)) $reps = (string) (int) $reps;
    $technique = $technique === null ? '' : trim((string) $technique);
    return [number_format((float) $weight, 2, '.', ''), $reps, $technique === '' ? null : $technique];
}

// Orario della serie (#26): solo un intero JSON da 0 a 86400 (secondi dall'inizio della sessione); assente o altro (negativo,
// oltre un giorno, testo, decimale, stringa) diventa NULL, mai un errore. Lo usano il salvataggio e il confronto del reinvio.
function workout_seconds_from_start($value): ?int
{
    return is_int($value) && $value >= 0 && $value <= 86400 ? $value : null;
}

// Una serie (riga di gym_workout_sets) nella forma di workout_history/read.php e di update_set.php
function workout_set_payload(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'set_number' => $row['set_number'],
        'weight' => $row['weight'],
        'reps' => $row['reps'],
        'intensity_technique' => $row['intensity_technique'],
        'is_warmup' => (bool) $row['is_warmup'],
        'seconds_from_start' => $row['seconds_from_start'] === null ? null : (int) $row['seconds_from_start'],
    ];
}
