<?php
// Il giorno da proporre ora all'utente: la lettura dal database della regola della Home (next_plan_day in
// lib/home_rules.php). Una sola copia, usata da workout_stats/dashboard.php (next_day) e da workout/read_plans.php
// (next_day_id), così la Home e il Focus propongono sempre lo stesso giorno.
require_once __DIR__ . '/home_rules.php';

// Il giorno proposto della scheda attiva ({id, name, exercises}), o null se non c'è una scheda attiva con giorni.
// I giorni sono in ordine (day_order, poi id); l'ultimo allenamento è il più recente per data, a pari data l'ultimo
// inserito.
function user_next_day(PDO $db, int $user_id): ?array {
    $stmt_days = $db->prepare("SELECT wd.id, wd.name, COUNT(we.id) AS exercises
                        FROM gym_workout_plans wp
                        JOIN gym_workout_days wd ON wd.plan_id = wp.id
                        LEFT JOIN gym_workout_exercises we ON we.day_id = wd.id
                        WHERE wp.user_id = ? AND wp.is_active = 1
                        GROUP BY wd.id, wd.name, wd.day_order
                        ORDER BY wd.day_order, wd.id");
    $stmt_days->execute([$user_id]);
    $plan_days = array_map(function ($row) {
        return ['id' => (int) $row['id'], 'name' => $row['name'], 'exercises' => (int) $row['exercises']];
    }, $stmt_days->fetchAll(PDO::FETCH_ASSOC));
    $stmt_last = $db->prepare("SELECT day_id FROM gym_workout_history WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 1");
    $stmt_last->execute([$user_id]);
    $last_day_id = $stmt_last->fetchColumn();
    return next_plan_day($plan_days, $last_day_id === false || $last_day_id === null ? null : (int) $last_day_id);
}
