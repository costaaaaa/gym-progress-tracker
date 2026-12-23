<?php
// Crea una scheda. Corpo JSON: name (obbligatorio), description, is_active e days (facoltativi).
// Con days (array non vuoto di { "name": "..." }, come in create_days.php) scheda e giorni nascono nella stessa
// transazione: tutti o niente. Risposte: 201 message e plan (più days: id, name, day_order, se c'era days); 400 name
// mancante o days malformato; 409 too_many_plans / too_many_days, controllati prima di creare; 503 se la creazione fallisce.
include_once '../../config/cors_headers.php';

include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../models/WorkoutPlan.php';

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

$workout_plan = new WorkoutPlan($db);

$data = json_decode(file_get_contents("php://input"));

if (!empty($data->name)) {
    // days presente (anche null o vuoto) va validato; assente = la scheda senza giorni, come sempre
    $day_names = [];
    if (property_exists($data, 'days')) {
        $days = is_array($data->days) ? $data->days : [];
        foreach ($days as $day) {
            if (is_object($day) && isset($day->name) && is_string($day->name) && trim($day->name) !== '') {
                $day_names[] = $day->name;
            }
        }
        // days vuoto, non array o con un elemento senza un nome di testo: non si crea niente
        if (count($days) === 0 || count($day_names) !== count($days)) {
            http_response_code(400);
            echo json_encode(array("message" => t_server('workout.days_create_incomplete')));
            exit;
        }
    }

    enforce_tier_limit($db, $user_id, 'plans', $workout_plan->countByUser($user_id), 'too_many_plans', 'workout.too_many_plans');
    if (count($day_names) > 0) {
        // Tutta la richiesta o niente, come in create_days.php: la scheda è nuova, quindi i giorni sono tutti quelli di days
        enforce_tier_limit($db, $user_id, 'days_per_plan', 0, 'too_many_days', 'workout.too_many_days', count($day_names));
    }

    $workout_plan->user_id = $user_id;
    $workout_plan->name = $data->name;
    $workout_plan->description = isset($data->description) ? $data->description : "";
    // Se il client non chiede is_active, la scheda nasce attiva solo se l'utente non ne ha una attiva
    $requested_active = isset($data->is_active) ? filter_var($data->is_active, FILTER_VALIDATE_BOOLEAN) : null;

    // Create the workout plan
    if ($workout_plan->createAtMostOneActive($requested_active, $day_names)) {
        http_response_code(201);

        $response = array(
            "message" => t_server('workout.plan_created'),
            "plan" => array(
                "id" => $workout_plan->id,
                "name" => $workout_plan->name,
                "description" => $workout_plan->description,
                "is_active" => $workout_plan->is_active
            )
        );
        if (count($day_names) > 0) {
            $response["days"] = $workout_plan->days;
        }
        echo json_encode($response);
    } else {
        http_response_code(503);

        echo json_encode(array("message" => t_server('workout.plan_create_failed')));
    }
} else {
    http_response_code(400);

    echo json_encode(array("message" => t_server('workout.plan_create_incomplete')));
}