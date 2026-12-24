<?php
// POST {day_id, direction: "up" | "down"} → sposta un giorno di una scheda dell'utente di un posto: scambia con il vicino
// e rinumera i giorni 1..n (anche da buchi o pareggi in day_order). Cambia solo day_order: nomi, esercizi e le altre schede
// restano. Primo giorno «su» o ultimo «giù»: niente da fare, 200. La transazione prende i blocchi nell'ordine di
// WorkoutDay::delete() (prima la scheda, poi i giorni): vedi WorkoutDay::move().
// Risposte: 200 message e days (id, name, day_order, tutti i giorni della scheda nell'ordine nuovo); 400 dati mancanti o
// direction diversa da up e down; 404 giorno non di una scheda dell'utente, o eliminato mentre la richiesta aspettava;
// 409 plan_read_only; 503 se il salvataggio fallisce.
include_once '../../config/cors_headers.php';

include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../models/WorkoutDay.php';

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    api_error(405, 'method_not_allowed', t_server('common.method_not_allowed'));
}

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

$data = json_decode(file_get_contents("php://input"));

if (empty($data->day_id) || !isset($data->direction)) {
    api_json_response(array('success' => false, 'message' => t_server('workout.day_reorder_incomplete')), 400);
}
if ($data->direction !== 'up' && $data->direction !== 'down') {
    api_json_response(array('success' => false, 'message' => t_server('workout.reorder_direction_invalid')), 400);
}

$day_id = (int)$data->day_id;

if (!workout_day_belongs_to_user($db, $day_id, $user_id)) {
    api_not_found();
}
require_day_plan_writable($db, $user_id, $day_id);

$workout_day = new WorkoutDay($db);
$workout_day->id = $day_id;

try {
    $days = $workout_day->move($data->direction);
} catch (Exception $e) {
    error_log("Errore in reorder_day.php: " . $e->getMessage());
    api_json_response(array('success' => false, 'message' => t_server('workout.day_reorder_failed')), 503);
}

if ($days === null) {
    // eliminato nel frattempo da un'altra richiesta
    api_not_found();
}

api_json_response(array(
    'success' => true,
    'message' => t_server('workout.day_reordered'),
    'days' => $days
));
