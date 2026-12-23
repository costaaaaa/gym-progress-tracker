<?php
// Aggiunge giorni a una scheda. Corpo JSON: plan_id e days (array non vuoto di { "name": "..." }, il nome è di
// testo e non vuoto), più il campo facoltativo keep_weekly_goal. I giorni nuovi vanno dopo l'ultimo presente
// (day_order da MAX + 1; da 1 se la scheda è vuota), nell'ordine dato. La scheda è bloccata nella transazione:
// due richieste insieme non prendono lo stesso ordine né superano il tetto del livello.
// Due modi d'uso: i client che creano la scheda con due richieste la chiamano su una scheda vuota (ordini 1..N,
// risposta di sempre); la pagina della scheda ci aggiunge un giorno a una scheda che ne ha già.
// keep_weekly_goal: true = se aggiungere i giorni cambierebbe l'obiettivo settimanale automatico (scheda attiva,
// nessun obiettivo scelto in vigore), resta quello di prima, fissato da questa settimana
// (keep_weekly_goal_for_new_days, lib/workout_gamification.php). Negli altri casi il campo è ignorato.
// Risposte: 201 message, days (id, name, day_order) e weekly_goal (l'obiettivo in vigore dopo l'operazione);
// 400 plan_id o days mancanti, days vuoto o con un nome mancante o non di testo; 404 scheda non dell'utente;
// 409 plan_read_only o too_many_days; 503 se la creazione fallisce (non resta niente).
include_once '../../config/cors_headers.php';

include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../models/WorkoutDay.php';
include_once '../../models/WorkoutPlan.php';
require_once '../../lib/workout_gamification.php';

$database = new Database();
$db = $database->getConnection();

$user_id = require_authenticated_user($db);

$data = json_decode(file_get_contents("php://input"));

$day_names = !empty($data->plan_id) ? workout_day_names($data->days ?? null) : null;

if ($day_names !== null) {
    if (!workout_plan_belongs_to_user($db, $data->plan_id, $user_id)) {
        api_not_found();
    }

    require_plan_writable($db, $user_id, $data->plan_id);

    $keep_weekly_goal = ($data->keep_weekly_goal ?? false) === true;
    $plan_id = (int)$data->plan_id;
    $workout_day = new WorkoutDay($db);
    $created_days = array();

    // Tutti i giorni o nessuno: un errore a metà annulla anche quelli già inseriti
    $db->beginTransaction();
    try {
        // La scheda resta bloccata fino alla fine: conteggio e ultimo ordine si leggono dopo, quindi vedono le aggiunte già confermate
        $stmt = $db->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE");
        $stmt->execute([$plan_id, (int)$user_id]);
        if ($stmt->fetchColumn() === false) {
            // Eliminata dopo il controllo di sopra
            $db->rollBack();
            api_not_found();
        }
        $stmt = $db->prepare("SELECT COUNT(*), COALESCE(MAX(day_order), 0) FROM gym_workout_days WHERE plan_id = ?");
        $stmt->execute([$plan_id]);
        list($present, $last_order) = array_map('intval', $stmt->fetch(PDO::FETCH_NUM));

        // Tutta la richiesta o niente: giorni già presenti + nuovi non superano il tetto del livello
        if ($present + count($day_names) > user_limits($db, $user_id)['days_per_plan']) {
            $db->rollBack();
            enforce_tier_limit($db, $user_id, 'days_per_plan', $present, 'too_many_days', 'workout.too_many_days', count($day_names));
        }

        if ($keep_weekly_goal) {
            keep_weekly_goal_for_new_days($db, (int)$user_id, $plan_id, count($day_names), user_now());
        }

        foreach ($day_names as $index => $name) {
            $workout_day->plan_id = $plan_id;
            $workout_day->name = $name;
            $workout_day->day_order = $last_order + $index + 1;

            if (!$workout_day->create()) {
                throw new RuntimeException('giorno non creato');
            }
            $created_days[] = array(
                "id" => $workout_day->id,
                "name" => $workout_day->name,
                "day_order" => $workout_day->day_order
            );
        }

        $db->commit();
    } catch (Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        api_log_exception('create_days', $e);
        $created_days = array();
    }

    if (count($created_days) === count($day_names)) {
        http_response_code(201);

        echo json_encode(array(
            "message" => t_server('workout.days_created'),
            "days" => $created_days,
            "weekly_goal" => weekly_goals($db, [(int)$user_id])[(int)$user_id]
        ));
    } else {
        http_response_code(503);

        echo json_encode(array("message" => t_server('workout.days_create_failed')));
    }
} else {
    http_response_code(400);

    echo json_encode(array("message" => t_server('workout.days_create_incomplete')));
}
