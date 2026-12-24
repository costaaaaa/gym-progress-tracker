<?php
// POST {day_id, name} → rinomina un giorno di una scheda dell'utente. Cambia solo il nome: l'ordine e gli altri giorni
// non si toccano, e due giorni possono avere lo stesso nome. Il nome segue la regola comune dei nomi scelti dall'utente,
// la stessa dei bilancieri personalizzati (lib/name_rules.php): ripulito dagli spazi in testa e in coda, con almeno un
// carattere visibile, senza a capo né caratteri di controllo o di formato, al massimo WORKOUT_DAY_NAME_MAX caratteri
// (contati come caratteri, non come byte). Lo storico degli allenamenti già fatti legge il nome dal giorno, quindi
// mostra quello nuovo.
// Risposte: 200 message e day (id, name, day_order, col nome salvato); 400 day_id mancante, o day_name_invalid se il
// nome manca, non è di testo, non ha niente di visibile, ha caratteri non ammessi o è troppo lungo; 404 giorno non di
// una scheda dell'utente; 409 plan_read_only; 503 se il salvataggio fallisce.
include_once '../../config/cors_headers.php';

include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../lib/name_rules.php';
include_once '../../models/WorkoutDay.php';

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    api_error(405, 'method_not_allowed', t_server('common.method_not_allowed'));
}

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

$data = json_decode(file_get_contents("php://input"));

if (empty($data->day_id)) {
    api_json_response(array('success' => false, 'message' => t_server('workout.day_rename_incomplete')), 400);
}

$day_id = (int)$data->day_id;

if (!workout_day_belongs_to_user($db, $day_id, $user_id)) {
    api_not_found();
}
require_day_plan_writable($db, $user_id, $day_id);

[$name, $problem] = user_name_check($data->name ?? null, WORKOUT_DAY_NAME_MAX);
// Qualunque problema chiude con 400: un codice nuovo senza testo suo cade su «vuoto», mai su un nome null da salvare
if ($problem !== null) {
    $message = match ($problem) {
        'chars' => t_server('workout.day_name_chars'),
        'long' => t_server('workout.day_name_too_long', array('max' => WORKOUT_DAY_NAME_MAX)),
        default => t_server('workout.day_name_empty'),
    };
    api_error(400, 'day_name_invalid', $message);
}

$workout_day = new WorkoutDay($db);
$workout_day->id = $day_id;
$workout_day->name = $name;

try {
    $renamed = $workout_day->rename();
} catch (Exception $e) {
    error_log("Errore in update_day.php: " . $e->getMessage());
    $renamed = false;
}
if (!$renamed) {
    api_json_response(array('success' => false, 'message' => t_server('workout.day_rename_failed')), 503);
}

// Letto dal database: la risposta riporta il nome e l'ordine che ci sono davvero
if (!$workout_day->readOne()) {
    // eliminato nel frattempo da un'altra richiesta
    api_not_found();
}

api_json_response(array(
    'success' => true,
    'message' => t_server('workout.day_renamed'),
    'day' => array(
        'id' => (int)$workout_day->id,
        'name' => $workout_day->name,
        'day_order' => (int)$workout_day->day_order
    )
));
