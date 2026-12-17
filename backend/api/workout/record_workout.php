<?php
include_once '../../config/cors_headers.php';
include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../config/rate_limiter.php';
include_once '../../models/WorkoutHistory.php';
include_once '../../models/WorkoutSet.php';
include_once '../../models/Exercise.php';
require_once '../../lib/id_rules.php';
require_once '../../lib/home_rules.php';
require_once '../../lib/plate_rules.php';
require_once '../../lib/workout_gamification.php';
require_once '../../lib/workout_set_rules.php';

// Id delle serie di un allenamento, nell'ordine di $records (gli elementi del salvataggio): un id per elemento, null per quelli
// senza exercise_id, che non si salvano. Serve al Focus per correggere una serie dopo il salvataggio.
// Rileggendo un allenamento già salvato l'elenco si ricava solo se le righe corrispondono agli elementi, una per una: stesso
// esercizio, stesso numero di serie, riscaldamento e stessi valori (peso, ripetizioni, tecnica, con lo stesso confronto di
// update_set.php per «serie identica») e stesso momento (seconds_from_start), nell'ordine in cui sono state scritte.
// Altrimenti ritorna null e il campo non c'è: il client non deve mostrare come salvato un valore che per il server è un altro,
// né correggere con un id abbinato a una serie sbagliata.
function saved_set_ids(PDO $db, int $workout_id, array $records): ?array
{
    $stmt = $db->prepare("SELECT id, exercise_id, set_number, weight, reps, intensity_technique, is_warmup, seconds_from_start FROM gym_workout_sets WHERE workout_history_id = ? ORDER BY id");
    $stmt->execute([$workout_id]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $ids = [];
    $next = 0;
    foreach ($records as $record) {
        if (!isset($record->exercise_id) || empty($record->exercise_id)) {
            $ids[] = null;
            continue;
        }
        $row = $rows[$next++] ?? null;
        if ($row === null || (int) $row['exercise_id'] !== (int) $record->exercise_id || (int) $row['set_number'] !== (int) $record->set_number) {
            return null;
        }
        // Il riscaldamento non ha tecnica: da una parte e dall'altra non conta
        $is_warmup = (bool) $row['is_warmup'];
        if ($is_warmup !== filter_var($record->is_warmup ?? false, FILTER_VALIDATE_BOOLEAN)) return null;
        $sent_technique = isset($record->intensity_technique) ? $record->intensity_technique : null;
        if (workout_set_state($row['weight'], $row['reps'], $is_warmup ? null : $row['intensity_technique'])
            !== workout_set_state($record->weight, $record->reps, $is_warmup ? null : $sent_technique)) {
            return null;
        }
        // Il momento della serie, normalizzato come lo scrive il salvataggio: due serie uguali si distinguono solo da lui
        $row_seconds = $row['seconds_from_start'] === null ? null : (int) $row['seconds_from_start'];
        if ($row_seconds !== workout_seconds_from_start($record->seconds_from_start ?? null)) return null;
        $ids[] = (int) $row['id'];
    }
    return $next === count($rows) ? $ids : null;
}

// Allenamento già salvato con la stessa chiave: per il client è un successo, senza nuovi XP.
// Lo streak serve al riepilogo e alla card di condivisione, che altrimenti lo mostrerebbero vuoto.
function already_saved_response($db, $user_id, $workout_id, array $records)
{
    $stmt = $db->prepare("SELECT current_streak_weeks FROM gym_user_gamification WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $response = [
        'success'              => true,
        'already_saved'        => true,
        'message'              => t_server('workout.record_already_saved'),
        'id'                   => $workout_id,
        'current_streak_weeks' => (int) $stmt->fetchColumn(),
    ];
    $set_ids = saved_set_ids($db, (int) $workout_id, $records);
    if ($set_ids !== null) $response['set_ids'] = $set_ids;
    api_json_response($response);
}

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

try {
    $data = json_decode(file_get_contents("php://input"));

    if (!$data || !isset($data->workout_records) || !is_array($data->workout_records) || empty($data->workout_records)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => t_server('workout.record_invalid')]);
        exit;
    }

    // Limiti di colonna (gym_workout_sets): weight decimal(5,2), reps varchar(50). Peso 0 ammesso
    // (corpo libero, macchinari senza carico); oltre i limiti il database darebbe un 500 generico.
    // Ripetizioni: intero da 1 a 250, come le controllano le app (un 910 nato da "9" scritto
    // accanto a "10" falserebbe volume, record e obiettivi).
    if (count($data->workout_records) > 500) {
        api_json_response(['success' => false, 'message' => t_server('workout.record_too_many_sets')], 400);
    }
    // Testi liberi: stringhe, con i limiti delle colonne
    if (!free_text_ok($data, 'notes')) {
        api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
    }
    foreach ($data->workout_records as $record) {
        if (!is_object($record)) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
        }
        if (!free_text_ok($record, 'intensity_technique')) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
        }
        if (!isset($record->exercise_id) || empty($record->exercise_id)) continue;
        // L'identificatore convertito sostituisce quello grezzo: visibilità, controllo premium, serie
        // salvate e gamification usano tutti lo stesso valore.
        $record->exercise_id = parse_positive_id($record->exercise_id);
        if ($record->exercise_id === null) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
        }
        $weight = $record->weight ?? null;
        $reps = $record->reps ?? null;
        $set_number = $record->set_number ?? null;
        // Limiti di peso e ripetizioni: gli stessi della correzione di una serie salvata (lib/workout_set_rules.php)
        $weight_error = workout_weight_error($db, $user_id, $weight);
        if ($weight_error !== null) {
            api_json_response(['success' => false, 'message' => $weight_error], 400);
        }
        $reps_error = workout_reps_error($reps);
        if ($reps_error !== null) {
            api_json_response(['success' => false, 'message' => $reps_error], 400);
        }
        if (!is_int($set_number) || $set_number < 1 || $set_number > 100) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_sets_invalid')], 400);
        }
    }

    // Allenamento da sostituire (facoltativo): un client che rimanda un allenamento già salvato con serie cambiate lo
    // indica qui, e il salvataggio lo toglie e scrive il nuovo in una sola transazione (vedi sotto). Un id non valido
    // è un 400 come gli altri campi; uno che non c'è o non è dell'utente non è un errore (nessuna cancellazione).
    $replaces_workout_id = null;
    if (isset($data->replaces_workout_id)) {
        $replaces_workout_id = parse_positive_id($data->replaces_workout_id);
        if ($replaces_workout_id === null) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
        }
    }

    // Chiave del client contro i doppi invii: la genera all'inizio della sessione e la rimanda a
    // ogni tentativo. Se la risposta del primo salvataggio si è persa, il secondo trova
    // l'allenamento già salvato e non ridà XP, streak e volume. Senza chiave (app vecchie) si
    // salva come sempre.
    $idempotency_key = null;
    if (isset($data->idempotency_key)) {
        if (!is_string($data->idempotency_key) || !preg_match('/^[A-Za-z0-9_-]{8,64}$/', $data->idempotency_key)) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_invalid')], 400);
        }
        $idempotency_key = $data->idempotency_key;
        $saved_id = WorkoutHistory::findIdByIdempotencyKey($db, $user_id, $idempotency_key);
        if ($saved_id !== null) already_saved_response($db, $user_id, $saved_id, $data->workout_records);
    }

    // Solo esercizi approvati o creati dall'utente: quelli in attesa degli altri non si usano
    $exercise_ids = array();
    foreach ($data->workout_records as $record) {
        if (isset($record->exercise_id) && !empty($record->exercise_id)) {
            $exercise_ids[$record->exercise_id] = true;
        }
    }
    foreach (array_keys($exercise_ids) as $eid) {
        if (!Exercise::isVisibleTo($db, $eid, $user_id)) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => t_server('workout.exercise_not_found')]);
            exit;
        }
    }

    // Cambiare o aggiungere esercizi rispetto alla scheda durante il Focus Mode è premium
    // (focus_session_edit). Senza, ogni set deve essere di un esercizio presente nel giorno di
    // scheda indicato (day_id), che sia dell'utente. Il controllo sta qui perché quello dei client
    // si aggira: chi forza l'interfaccia vede l'esercizio a schermo ma non lo salva.
    if (!user_has_feature($db, $user_id, 'focus_session_edit')) {
        $pairs = array();
        foreach ($data->workout_records as $record) {
            if (!isset($record->exercise_id) || empty($record->exercise_id)) continue;
            $day = isset($record->day_id) && is_numeric($record->day_id) ? (int) $record->day_id : 0;
            $eid = $record->exercise_id;
            $pairs[$day . ':' . $eid] = array($day, $eid);
        }
        $stmt_in_plan = $db->prepare(
            "SELECT 1
             FROM gym_workout_exercises we
             JOIN gym_workout_days d ON d.id = we.day_id
             JOIN gym_workout_plans p ON p.id = d.plan_id
             WHERE we.day_id = ? AND we.exercise_id = ? AND p.user_id = ?
             LIMIT 1"
        );
        foreach ($pairs as $pair) {
            $stmt_in_plan->execute(array($pair[0], $pair[1], $user_id));
            if (!$stmt_in_plan->fetchColumn()) {
                http_response_code(403);
                echo json_encode([
                    'success' => false,
                    'code'    => 'premium_required',
                    'message' => t_server('workout.record_premium_required'),
                ]);
                exit;
            }
        }
    }

    // Giorno di scheda dell'allenamento: quello indicato da tutti gli elementi, se è di una scheda dell'utente;
    // altrimenti NULL (app vecchie, allenamento passato, giorni diversi). Mai un errore.
    $workout_day_id = workout_records_day($data->workout_records);
    if ($workout_day_id !== null) {
        $stmt_day = $db->prepare(
            "SELECT 1 FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id WHERE d.id = ? AND p.user_id = ?"
        );
        $stmt_day->execute(array($workout_day_id, $user_id));
        if (!$stmt_day->fetchColumn()) $workout_day_id = null;
    }

    // Data dell'allenamento: start_time se l'inizio è entro 4 ore, altrimenti adesso. È l'ora locale
    // del luogo ($time_zone: quello del payload se valido, altrimenti il fuso del dispositivo).
    // Bozza ripresa in ritardo: il client manda backdated=true, start_time sul giorno scelto e
    // ended_at (ultimo set registrato) spostato dello stesso scarto.
    $time_zone = valid_time_zone($data->time_zone ?? null) ?? request_time_zone();
    $now = new DateTimeImmutable('now', new DateTimeZone($time_zone));
    $started = $now;
    $start_gap = null;
    $start = null;

    if (!empty($data->start_time)) {
        try {
            $start = client_datetime($data->start_time, $time_zone);
            $gap_seconds = $now->getTimestamp() - $start->getTimestamp();
            if ($gap_seconds >= 0 && $gap_seconds <= 4 * 3600) {
                $started = $start;
                $start_gap = $gap_seconds;
            }
        } catch (Exception $e) {
            $start = null;
        }
    }

    $duration_seconds = null;
    if ($start_gap !== null) {
        // Durata: quella del client (fermata a fine allenamento, prima di note e salvataggio) se
        // plausibile, altrimenti il tempo dall'inizio. Le app che non mandano duration_seconds
        // ottengono così una durata comunque; senza start_time valido resta NULL.
        $duration_seconds = $start_gap;
        if (isset($data->duration_seconds) && is_numeric($data->duration_seconds)) {
            $client_duration = (int) $data->duration_seconds;
            if ($client_duration > 0 && $client_duration <= $start_gap + 300) {
                $duration_seconds = $client_duration;
            }
        }
    } elseif (!empty($data->backdated) && $start) {
        // Sessione ripresa in ritardo: start_time è già sul giorno scelto dall'utente. Il client
        // limita la scelta a 7 giorni fa, contati nel fuso della bozza; qui 8 giorni, contati nel fuso
        // del dispositivo: il margine assorbe la differenza fra i due fusi. Il resto (data locale,
        // tetto al futuro, ended_at) resta nel fuso dell'allenamento.
        if ($start < user_now()->setTime(0, 0)->modify('-8 days')) {
            api_json_response(['success' => false, 'message' => t_server('workout.record_date_invalid')], 400);
        }
        $started = $start > $now ? $now : $start;

        if (!empty($data->ended_at)) {
            try {
                $ended_gap = client_datetime($data->ended_at, $time_zone)->getTimestamp() - $start->getTimestamp();
                if ($ended_gap > 0 && $ended_gap <= 12 * 3600) $duration_seconds = $ended_gap;
            } catch (Exception $e) {
                // ended_at non valido: durata NULL
            }
        }
    }
    if ($duration_seconds !== null && $duration_seconds < 60) $duration_seconds = null;

    // Il limite conta solo i salvataggi da scrivere (non 400 né reinvii); con richieste
    // contemporanee può essere superato di poco
    enforce_rate_limit($db, 'workout_save_user', 'workout:save:user:' . $user_id);

    $db->beginTransaction();

    try {
        // Ordine dei lock: con exercise_bars prima la riga dell'utente in gym_users (qui, per la scelta del bilanciere, che
        // più sotto si legge e si scrive), poi la sua riga di gamification, poi allenamenti e serie; senza exercise_bars la
        // gamification è la prima istruzione. delete.php, update_set.php e update_date.php hanno lo stesso ordine
        // gamification poi allenamento o serie. gym_users sta prima perché l'INSERT di lock_gamification_row prende un lock
        // condiviso sulla riga dell'utente in gym_users (misurato su MySQL 9.7 in
        // performance_schema.data_locks: S,REC_NOT_GAP; la causa non è accertata) prima di quello esclusivo sulla riga di gamification. Due richieste
        // dello stesso utente lo tengono entrambe, una aspetta la gamification dell'altra e l'altra chiede gym_users in
        // esclusiva (exercise_bars): deadlock. L'INSERT in gym_workout_history non prende nessun lock su gym_users.
        // Sono le prime istruzioni della transazione: due richieste dello stesso utente si mettono in fila qui, e ogni
        // lettura che segue vede quello che le altre hanno confermato nel frattempo (una sostituzione che aspetta il lock
        // vede la pausa fra sessioni con XP e i conteggi di un altro salvataggio appena confermato).
        if (isset($data->exercise_bars) && is_object($data->exercise_bars)) {
            $db->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute(array($user_id));
        }
        lock_gamification_row($db, $user_id);

        // Sostituzione: prima di scrivere il nuovo si toglie quello che il vecchio aveva dato (XP, livelli, premi) e lo si
        // cancella, come workout_history/delete.php, così i conti del nuovo partono dallo stato senza il vecchio.
        // La chiave di idempotenza è già stata guardata sopra: un reinvio non arriva fin qui e non cancella nulla.
        // Un allenamento che non c'è più, è di un altro utente o l'ha cancellato un'altra richiesta nel frattempo non si
        // distingue: nessuna cancellazione, deleted_workout_id e replaced_workout_id null.
        $deleted_workout_id = null;
        if ($replaces_workout_id !== null
            && WorkoutHistory::deleteUndoingGamification($db, $user_id, $replaces_workout_id) !== null) {
            $deleted_workout_id = $replaces_workout_id;
        }

        $workout_history = new WorkoutHistory($db);
        $workout_history->user_id = $user_id;
        $workout_history->date = $started->format('Y-m-d H:i:s');
        $workout_history->time_zone = $time_zone;
        $workout_history->duration_seconds = $duration_seconds;
        $workout_history->notes = isset($data->notes) ? $data->notes : '';
        $workout_history->idempotency_key = $idempotency_key;
        $workout_history->day_id = $workout_day_id;

        if (!$workout_history->create()) {
            throw new Exception("Impossibile registrare l'allenamento");
        }

        $workout_id = $workout_history->id;
        $sets_saved = 0;
        $set_ids = []; // un posto per ogni elemento di workout_records: l'id della serie, null se l'elemento non si salva
        $workout_set = new WorkoutSet($db);

        foreach ($data->workout_records as $record) {
            if (!isset($record->exercise_id) || empty($record->exercise_id)) {
                $set_ids[] = null;
                continue;
            }

            $workout_set->workout_history_id = $workout_id;
            $workout_set->exercise_id = $record->exercise_id;
            $workout_set->set_number = $record->set_number;
            $workout_set->weight = $record->weight;
            $workout_set->reps = $record->reps;
            $workout_set->intensity_technique = isset($record->intensity_technique) && $record->intensity_technique !== "" ? $record->intensity_technique : null;
            // true/1/"1"/"true" = riscaldamento; false/0/"0"/"false"/assente = serie allenante
            $workout_set->is_warmup = filter_var($record->is_warmup ?? false, FILTER_VALIDATE_BOOLEAN);
            // Orario della serie (#26): vedi workout_seconds_from_start
            $workout_set->seconds_from_start = workout_seconds_from_start($record->seconds_from_start ?? null);

            if ($workout_set->create()) {
                $sets_saved++;
                $set_ids[] = (int) $workout_set->id;
            } else {
                throw new Exception("Impossibile salvare il set per l'esercizio ID: {$record->exercise_id}");
            }
        }

        // Bilanciere scelto in Focus per gli esercizi di questo allenamento (facoltativo): si aggiornano solo le chiavi arrivate, per
        // gli esercizi salvati e i bilancieri che l'utente ha; il resto si ignora in silenzio (vedi exercise_bars_apply)
        if (isset($data->exercise_bars) && is_object($data->exercise_bars)) {
            $stmt_bars = $db->prepare("SELECT plate_setup, exercise_bars FROM gym_users WHERE id = ? FOR UPDATE");
            $stmt_bars->execute(array($user_id));
            $bars_row = $stmt_bars->fetch(PDO::FETCH_ASSOC);
            $current_bars = exercise_bars_stored($bars_row['exercise_bars']);
            $new_bars = exercise_bars_apply($current_bars, (array) $data->exercise_bars, array_keys($exercise_ids), plate_setup_stored($bars_row['plate_setup']));
            if ($new_bars !== $current_bars) {
                $db->prepare("UPDATE gym_users SET exercise_bars = ? WHERE id = ?")->execute(array(json_encode((object) $new_bars), $user_id));
            }
        }

        $gamification = apply_workout_gamification($db, $user_id, (int) $workout_id, $started, $duration_seconds, $data->workout_records);

        $db->commit();

        http_response_code(201);
        $response = array_merge([
            'success'          => true,
            'message'          => t_server('workout.record_saved'),
            'id'               => $workout_id,
            'sets_saved'       => $sets_saved,
            'duration_seconds' => $duration_seconds,
            'set_ids'          => $set_ids,
        ], $gamification);
        // Solo se il client l'ha chiesta: le risposte di chi non sostituisce restano quelle di sempre
        if ($replaces_workout_id !== null) $response['replaced_workout_id'] = $deleted_workout_id;
        echo json_encode($response);

    } catch (Exception $e) {
        $db->rollBack();
        // Due invii con la stessa chiave arrivati insieme: il secondo trova l'indice unico occupato
        if ($idempotency_key !== null && $e instanceof PDOException && ($e->errorInfo[1] ?? null) == 1062) {
            $saved_id = WorkoutHistory::findIdByIdempotencyKey($db, $user_id, $idempotency_key);
            if ($saved_id !== null) already_saved_response($db, $user_id, $saved_id, $data->workout_records);
        }
        throw $e;
    }

} catch (Exception $e) {
    error_log("Error in record_workout.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => t_server('workout.record_error')
    ]);
}
