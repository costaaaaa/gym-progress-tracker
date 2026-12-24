<?php
/**
 * Workout Plans Read API
 */

// Include common CORS headers (this also starts the session and output buffering)
include_once '../../config/cors_headers.php';

// Disable error display only after CORS headers to ensure clean JSON
error_reporting(0);
ini_set('display_errors', 0);

include_once '../../config/database.php';
include_once '../../config/api_helpers.php';
include_once '../../models/WorkoutPlan.php';
include_once '../../models/WorkoutDay.php';
include_once '../../models/WorkoutExercise.php';
require_once '../../lib/next_day.php';

try {
    $database = new Database();
    $db = $database->getConnection();

    if (!$db) {
        throw new Exception("Impossibile stabilire una connessione al database.");
    }

    $user_id = require_authenticated_user($db);

    $plans_query = "SELECT id, name, description, is_active, created_at, updated_at
                    FROM gym_workout_plans
                    WHERE user_id = ?
                    ORDER BY created_at DESC";
    $stmt = $db->prepare($plans_query);
    $stmt->bindParam(1, $user_id);
    $stmt->execute();
    $plans = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $num = count($plans);

    $limits = user_limits($db, $user_id);

    $plans_arr = array();
    $plans_arr["records"] = array();
    // Il giorno da proporre della scheda attiva (la stessa regola della Home), così il Focus lo sceglie già all'ingresso
    $plans_arr["next_day_id"] = user_next_day($db, $user_id)['id'] ?? null;

    if ($num > 0) {
        $plan_index_by_id = array();
        $day_index_by_id = array();
        $plan_ids = array();

        foreach ($plans as $row) {
            $id = $row['id'];
            $plan_item = array(
                "id" => $id,
                "name" => $row['name'],
                "description" => $row['description'] ?? "",
                "is_active" => $row['is_active'],
                "created_at" => $row['created_at'],
                "updated_at" => $row['updated_at'],
                "days" => array()
            );

            $plan_index_by_id[$id] = count($plans_arr["records"]);
            $plan_ids[] = $id;
            $plans_arr["records"][] = $plan_item;
        }

        $placeholders = implode(',', array_fill(0, count($plan_ids), '?'));
        $days_query = "SELECT id, plan_id, name, day_order
                       FROM gym_workout_days
                       WHERE plan_id IN ($placeholders)
                       ORDER BY plan_id ASC, day_order ASC, id ASC";
        $days_stmt = $db->prepare($days_query);
        foreach ($plan_ids as $index => $plan_id) {
            $days_stmt->bindValue($index + 1, $plan_id, PDO::PARAM_INT);
        }
        $days_stmt->execute();
        $day_ids = array();

        while ($day_row = $days_stmt->fetch(PDO::FETCH_ASSOC)) {
            $day_item = array(
                "id" => $day_row["id"],
                "name" => $day_row["name"],
                "day_order" => $day_row["day_order"],
                "exercises" => array()
            );

            $plan_index = $plan_index_by_id[$day_row["plan_id"]];
            $day_index = count($plans_arr["records"][$plan_index]["days"]);
            $plans_arr["records"][$plan_index]["days"][] = $day_item;
            $day_index_by_id[$day_row["id"]] = array($plan_index, $day_index);
            $day_ids[] = $day_row["id"];
        }

        if (count($day_ids) > 0) {
            $day_placeholders = implode(',', array_fill(0, count($day_ids), '?'));
            $exercises_query = "SELECT we.id, we.day_id, we.exercise_id, we.rest, we.notes,
                                       " . exercise_name_sql() . " AS exercise_name, e.muscle_group, e.equipment
                                FROM gym_workout_exercises we
                                LEFT JOIN gym_exercises e ON we.exercise_id = e.id
                                WHERE we.day_id IN ($day_placeholders)
                                ORDER BY we.day_id ASC, we.position ASC, we.id ASC";
            $exercises_stmt = $db->prepare($exercises_query);
            foreach ($day_ids as $index => $day_id) {
                $exercises_stmt->bindValue($index + 1, $day_id, PDO::PARAM_INT);
            }
            $exercises_stmt->execute();
            $exercise_rows = $exercises_stmt->fetchAll(PDO::FETCH_ASSOC);

            $planned_sets_by_exercise = WorkoutExercise::plannedSetsByExercises($db, array_column($exercise_rows, "id"));

            foreach ($exercise_rows as $exercise_row) {
                list($plan_index, $day_index) = $day_index_by_id[$exercise_row["day_id"]];
                $plans_arr["records"][$plan_index]["days"][$day_index]["exercises"][] = WorkoutExercise::toResponse(
                    $exercise_row,
                    $planned_sets_by_exercise[$exercise_row["id"]] ?? array()
                );
            }
        }
        // Sola lettura (lib/tier_limits.php): per scheda, così i client nascondono i comandi bloccati
        foreach ($plans_arr["records"] as &$plan_item) {
            $reason = planReadOnlyReason($num, count($plan_item["days"]), $limits);
            $plan_item["read_only"] = $reason !== null;
            $plan_item["read_only_reason"] = $reason;
        }
        unset($plan_item);
        http_response_code(200);
    } else {
        http_response_code(200);
        $plans_arr["message"] = t_server('workout.none_found');
    }

    if (ob_get_length()) ob_clean();
    header('Content-Type: application/json');
    echo json_encode($plans_arr);

} catch (Exception $e) {
    http_response_code(500);
    if (ob_get_length()) ob_clean();
    header('Content-Type: application/json');
    error_log("Errore in read_plans.php: " . $e->getMessage());
    echo json_encode(array("message" => t_server('common.server_error')));
}
ob_end_flush();
