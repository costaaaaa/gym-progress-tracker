<?php
// Eseguito da tests/auto_goal.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase (rules | past).
//
// Storia dell'obiettivo settimanale automatico (giorni della scheda attiva, 3 senza scheda), tabella
// gym_auto_goal_changes. Fase «rules»: la regola con «adesso» fissato (record_auto_goal_change, nei quattro fusi e
// in ogni giorno della settimana), i punti che cambiano la scheda attiva chiamati davvero dagli endpoint, la
// settimana che si chiude subito se l'obiettivo scende, il registro ricostruito prima del cambio, le richieste
// contemporanee senza stalli. Fase «past»: le settimane passate si giudicano con il loro obiettivo (salvataggio in
// ritardo, cambio data, allenamento tolto, registro ricostruito), l'export e l'eliminazione dell'account.
$backend = $argv[1];
$phase = $argv[2] ?? 'rules';
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require $backend . '/lib/workout_gamification.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8096;
const ZONES = ['UTC', 'Europe/Rome', 'America/Los_Angeles', 'Asia/Tokyo'];

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/ag-a.log', ['PHP_CLI_SERVER_WORKERS' => '4']);

$conn = (new Database())->getConnection();

function scalar($query, $params = [])
{
    global $conn;
    return dbScalar($conn, $query, $params);
}
function rows($query, $params = [])
{
    global $conn;
    return dbRows($conn, $query, $params);
}
function sql($query, $params = [])
{
    global $conn;
    dbSql($conn, $query, $params);
}
function api($method, $path, $auth = null, $body = null, $extra = [])
{
    return httpApi(PORT_A, $method, $path, $auth, $body, $extra);
}
function newUser($name, $tier = 'plus')
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, ?)",
        [$name, "$name@example.test", password_hash('Prova!AutoGoal2026', PASSWORD_DEFAULT), $tier]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda con i giorni di $names. Ritorna l'id della scheda
function newPlan($userId, array $names, $active = 1)
{
    global $conn;
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', ?)", [$userId, $active]);
    $plan = (int) $conn->lastInsertId();
    foreach ($names as $i => $name) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $name, $i + 1]);
    }
    return $plan;
}
// Scheda attiva con $n giorni
function planOf($userId, $n, $active = 1)
{
    return newPlan($userId, array_map(fn($i) => "G$i", range(1, max($n, 1))), $active);
}
function dayIds($planId)
{
    return array_map('intval', array_column(rows("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]), 'id'));
}
// Porta la scheda a $n giorni con SQL (come farebbe il codice nei punti che cambiano i giorni)
function setDays($planId, $n)
{
    $ids = dayIds($planId);
    for ($i = count($ids); $i < $n; $i++) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$planId, 'Nuovo' . $i, $i + 1]);
    }
    foreach (array_slice($ids, $n) as $id) {
        sql("DELETE FROM gym_workout_days WHERE id = ?", [$id]);
    }
}
// La storia automatica: [[from_yearweek, goal], ...]
function history($userId)
{
    return array_map(fn($r) => [(int) $r['from_yearweek'], (int) $r['goal']],
        rows("SELECT from_yearweek, goal FROM gym_auto_goal_changes WHERE user_id = ? ORDER BY from_yearweek", [$userId]));
}
function chosenChanges($userId)
{
    return array_map(fn($r) => [(int) $r['from_yearweek'], $r['goal'] === null ? null : (int) $r['goal']],
        rows("SELECT from_yearweek, goal FROM gym_weekly_goal_changes WHERE user_id = ? ORDER BY from_yearweek", [$userId]));
}
function setChosen($userId, $yearweek, $goal)
{
    sql("INSERT INTO gym_weekly_goal_changes (user_id, from_yearweek, goal) VALUES (?, ?, ?)", [$userId, $yearweek, $goal]);
}
// Obiettivo (scelto o automatico) di una settimana
function goalOf($userId, $yearweek)
{
    global $conn;
    return weekly_goals_for_week($conn, [$userId], $yearweek)[$userId];
}
// Obiettivo automatico di una settimana
function autoGoalOf($userId, $yearweek)
{
    global $conn;
    return auto_weekly_goals($conn, [$userId], $yearweek)[$userId];
}
function planGoal($userId)
{
    global $conn;
    return default_weekly_goals($conn, [$userId])[$userId];
}
function yearweek($zone, $modify = 'now')
{
    return (int) (new DateTime($modify, new DateTimeZone($zone)))->format('oW');
}
// Un cambio della scheda come lo fanno gli endpoint: valore di prima, modifica, registrazione con «adesso» fissato
function changeAt($userId, $planId, $daysAfter, DateTime $now)
{
    global $conn;
    $before = planGoal($userId);
    setDays($planId, $daysAfter);
    record_auto_goal_change($conn, $userId, $before, $now);
}
// $n allenamenti nella settimana di $weeksAgo settimane fa nel fuso $zone (dal lunedì, alle 12:00)
function workoutsInWeek($userId, $zone, $weeksAgo, $n)
{
    $d = new DateTime('monday this week 12:00', new DateTimeZone($zone));
    $d->modify("-$weeksAgo weeks");
    for ($i = 0; $i < $n; $i++) {
        sql("INSERT INTO gym_workout_history (user_id, date) VALUES (?, ?)", [$userId, $d->format('Y-m-d H:i:s')]);
        $d->modify('+1 day');
    }
}
function gamification($userId)
{
    return rows("SELECT total_xp, current_streak_weeks, longest_streak_weeks, last_completed_week FROM gym_user_gamification WHERE user_id = ?", [$userId])[0] ?? null;
}
function registry($userId)
{
    return array_map(fn($r) => [(int) $r['yearweek'], (int) $r['goal']],
        rows("SELECT yearweek, goal FROM gym_streak_weeks WHERE user_id = ? ORDER BY yearweek", [$userId]));
}
// Registro delle settimane già costruito (come dopo il primo uso): non si ricostruisce
function registryBuilt($userId)
{
    sql("INSERT INTO gym_user_gamification (user_id, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 0, 0, NULL, 0)
         ON DUPLICATE KEY UPDATE streak_floor_weeks = 0", [$userId]);
}
function profile($user, $zone)
{
    $r = api('GET', '/api/user/read.php', $user, null, ["X-Timezone: $zone"]);
    return $r[0] === 200 ? $r[1] : [];
}
// Lunedì (YYYY-MM-DD) della settimana di $yearweek
function mondayOf($yearweek)
{
    return yearweekMonday($yearweek)->format('Y-m-d');
}
// true se oggi, nel fuso $zone, è lunedì o martedì: un obiettivo che sale vale subito
function isEarlyWeek($zone)
{
    return (int) (new DateTime('now', new DateTimeZone($zone)))->format('N') <= 2;
}

if ($phase === 'rules') {
    // Settimana del 14-20 dicembre 2026 (202651); la 53ª del 2026 è 202653 (28 dicembre - 3 gennaio), poi 202701
    $moments = [
        'lunedì 00:10'    => ['2026-12-14 00:10:00', 'now'],
        'martedì 23:50'   => ['2026-12-15 23:50:00', 'now'],
        'mercoledì 00:10' => ['2026-12-16 00:10:00', 'next'],
        'giovedì 14:00'   => ['2026-12-17 14:00:00', 'next'],
        'domenica 23:30'  => ['2026-12-20 23:30:00', 'next'],
    ];

    echo "Salita 3 → 4: lunedì e martedì vale da questa settimana, da mercoledì dal lunedì dopo\n";
    foreach (ZONES as $zone) {
        foreach ($moments as $label => [$when, $starts]) {
            $now = new DateTime($when, new DateTimeZone($zone));
            $week = (int) $now->format('oW');
            $u = newUser('agUp' . md5($zone . $when));
            $plan = planOf($u['id'], 3);
            registryBuilt($u['id']);
            changeAt($u['id'], $plan, 4, $now);
            $expected = $starts === 'now' ? [[0, 3], [$week, 4]] : [[0, 3], [$week + 1, 4]];
            check("$zone, $label: storia " . json_encode($expected), history($u['id']) === $expected, json_encode(history($u['id'])));
            check("$zone, $label: obiettivo della settimana prima 3, di questa " . ($starts === 'now' ? 4 : 3) . ", della prossima 4",
                [goalOf($u['id'], $week - 1), goalOf($u['id'], $week), goalOf($u['id'], $week + 1)] === [3, $starts === 'now' ? 4 : 3, 4],
                json_encode([goalOf($u['id'], $week - 1), goalOf($u['id'], $week), goalOf($u['id'], $week + 1)]));
        }
    }

    echo "Discesa 4 → 3: vale subito in qualunque giorno\n";
    foreach (ZONES as $zone) {
        foreach ($moments as $label => [$when]) {
            $now = new DateTime($when, new DateTimeZone($zone));
            $week = (int) $now->format('oW');
            $u = newUser('agDown' . md5($zone . $when));
            $plan = planOf($u['id'], 4);
            registryBuilt($u['id']);
            changeAt($u['id'], $plan, 3, $now);
            check("$zone, $label: storia [[0, 4], [$week, 3]]", history($u['id']) === [[0, 4], [$week, 3]], json_encode(history($u['id'])));
            check("$zone, $label: obiettivo della settimana prima 4, di questa e della prossima 3",
                [goalOf($u['id'], $week - 1), goalOf($u['id'], $week), goalOf($u['id'], $week + 1)] === [4, 3, 3],
                json_encode([goalOf($u['id'], $week - 1), goalOf($u['id'], $week), goalOf($u['id'], $week + 1)]));
        }
    }

    echo "A cavallo d'anno\n";
    $now = new DateTime('2026-12-31 14:00:00', new DateTimeZone('Asia/Tokyo'));
    $u = newUser('agYear');
    $plan = planOf($u['id'], 3);
    registryBuilt($u['id']);
    changeAt($u['id'], $plan, 5, $now);
    check('giovedì 31 dicembre 2026 (settimana 202653): sale dalla 202701', history($u['id']) === [[0, 3], [202701, 5]], json_encode(history($u['id'])));
    check('202653 resta 3, 202701 è 5', goalOf($u['id'], 202653) === 3 && goalOf($u['id'], 202701) === 5);

    echo "Cambi che non cambiano l'obiettivo\n";
    $now = new DateTime('2026-12-17 14:00:00', new DateTimeZone('Europe/Rome'));
    $u = newUser('agSame');
    $plan = planOf($u['id'], 3);
    changeAt($u['id'], $plan, 3, $now);
    check('3 giorni e 3 giorni: niente scritto', history($u['id']) === []);
    $u2 = newUser('agSameFirst');
    changeAt($u2['id'], planOf($u2['id'], 3), 3, $now);
    check('prima scheda da 3 giorni (senza scheda valeva 3): niente scritto', history($u2['id']) === []);
    $u3 = newUser('agNever');
    $plan = planOf($u3['id'], 4);
    check('mai cambiato: tutte le settimane valgono quello di oggi (4)', history($u3['id']) === [] && goalOf($u3['id'], 202640) === 4 && goalOf($u3['id'], 202651) === 4 && goalOf($u3['id'], 202710) === 4);

    echo "Due cambi nella stessa settimana (mercoledì 16 dicembre 2026)\n";
    $wed = new DateTime('2026-12-16 12:00:00', new DateTimeZone('Europe/Rome'));
    $thu = new DateTime('2026-12-17 12:00:00', new DateTimeZone('Europe/Rome'));
    $mon = new DateTime('2026-12-14 09:00:00', new DateTimeZone('Europe/Rome'));
    $week = 202651;
    $u = newUser('agUpDown');
    $plan = planOf($u['id'], 3);
    changeAt($u['id'], $plan, 4, $wed);
    changeAt($u['id'], $plan, 3, $wed);
    check('su poi giù: il cambio rimandato non resta', history($u['id']) === [[0, 3]] && goalOf($u['id'], $week) === 3 && goalOf($u['id'], $week + 1) === 3, json_encode(history($u['id'])));
    $u = newUser('agDownUp');
    $plan = planOf($u['id'], 4);
    changeAt($u['id'], $plan, 3, $wed);
    changeAt($u['id'], $plan, 4, $wed);
    check('giù poi su: questa settimana resta 3 (la discesa vale subito), dal lunedì dopo 4',
        history($u['id']) === [[0, 4], [$week, 3], [$week + 1, 4]] && goalOf($u['id'], $week) === 3 && goalOf($u['id'], $week + 1) === 4, json_encode(history($u['id'])));
    $u = newUser('agDownUpMon');
    $plan = planOf($u['id'], 4);
    changeAt($u['id'], $plan, 3, $mon);
    changeAt($u['id'], $plan, 4, $mon);
    check('lunedì, giù poi su: questa settimana torna 4', history($u['id']) === [[0, 4], [$week, 4]] && goalOf($u['id'], $week) === 4, json_encode(history($u['id'])));
    $u = newUser('agUpUp');
    $plan = planOf($u['id'], 3);
    changeAt($u['id'], $plan, 4, $wed);
    changeAt($u['id'], $plan, 5, $thu);
    check('su a 4 poi su a 5: il cambio rimandato è uno solo, a 5', history($u['id']) === [[0, 3], [$week + 1, 5]] && goalOf($u['id'], $week) === 3 && goalOf($u['id'], $week + 1) === 5, json_encode(history($u['id'])));
    $u = newUser('agUpLess');
    $plan = planOf($u['id'], 3);
    changeAt($u['id'], $plan, 5, $wed);
    changeAt($u['id'], $plan, 4, $thu);
    check('su a 5 poi giù a 4: il cambio rimandato è a 4, questa settimana resta 3', history($u['id']) === [[0, 3], [$week + 1, 4]] && goalOf($u['id'], $week) === 3, json_encode(history($u['id'])));

    echo "Scheda eliminata: torna a 3\n";
    $u = newUser('agNoPlan');
    $plan = planOf($u['id'], 5);
    registryBuilt($u['id']);
    $before = planGoal($u['id']);
    sql("DELETE FROM gym_workout_days WHERE plan_id = ?", [$plan]);
    sql("DELETE FROM gym_workout_plans WHERE id = ?", [$plan]);
    record_auto_goal_change($conn, $u['id'], $before, $thu);
    check('da 5 a nessuna scheda (3): vale subito, prima valeva 5', history($u['id']) === [[0, 5], [$week, 3]] && goalOf($u['id'], $week - 1) === 5 && goalOf($u['id'], $week) === 3, json_encode(history($u['id'])));

    echo "Prima scheda di un account nuovo, giovedì\n";
    $u = newUser('agFirst');
    $before = planGoal($u['id']);
    $plan = planOf($u['id'], 4);
    record_auto_goal_change($conn, $u['id'], $before, $thu);
    check('senza scheda 3, scheda da 4 giorni: resta 3 fino a lunedì', history($u['id']) === [[0, 3], [$week + 1, 4]] && goalOf($u['id'], $week) === 3 && goalOf($u['id'], $week + 1) === 4, json_encode(history($u['id'])));

    echo "Obiettivo scelto in vigore: la storia si registra ma non vale\n";
    $u = newUser('agChosen');
    $plan = planOf($u['id'], 3);
    setChosen($u['id'], $week - 2, 5);
    changeAt($u['id'], $plan, 4, $thu);
    check('storia registrata (3 poi 4 dal lunedì dopo)', history($u['id']) === [[0, 3], [$week + 1, 4]], json_encode(history($u['id'])));
    check('vale il 5 scelto, questa settimana e la prossima', goalOf($u['id'], $week) === 5 && goalOf($u['id'], $week + 1) === 5);
    check('l\'automatico di quelle settimane è comunque 3 e 4', autoGoalOf($u['id'], $week) === 3 && autoGoalOf($u['id'], $week + 1) === 4);
    sql("INSERT INTO gym_weekly_goal_changes (user_id, from_yearweek, goal) VALUES (?, ?, NULL)", [$u['id'], $week + 1]);
    check('tornato al default dalla settimana dopo: vale l\'automatico (4)', goalOf($u['id'], $week + 1) === 4 && goalOf($u['id'], $week) === 5);

    echo "«Resta a N» fissa l'obiettivo in vigore questa settimana\n";
    $u = newUser('agKeep');
    $plan = planOf($u['id'], 4);
    sql("INSERT INTO gym_auto_goal_changes (user_id, from_yearweek, goal) VALUES (?, 0, 3), (?, ?, 4)", [$u['id'], $u['id'], $week + 1]);
    keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 1, $thu);
    check('in vigore 3, dal lunedì dopo 4, la scheda passa a 5: resta a 3 (non a 4) da questa settimana', chosenChanges($u['id']) === [[$week, 3]], json_encode(chosenChanges($u['id'])));

    echo "Impostazioni: weekly_goal_default è quello in vigore, weekly_goal_default_pending il cambio rimandato\n";
    foreach (ZONES as $zone) {
        $thisWeek = yearweek($zone);
        $u = newUser('agSet' . md5($zone));
        planOf($u['id'], 4);
        sql("INSERT INTO gym_auto_goal_changes (user_id, from_yearweek, goal) VALUES (?, 0, 3), (?, ?, 4)", [$u['id'], $u['id'], $thisWeek + 1]);
        $p = profile($u, $zone);
        check("$zone: default 3 in vigore, in arrivo 4 dal lunedì dopo",
            ($p['weekly_goal_default'] ?? null) === 3 && ($p['weekly_goal_default_pending'] ?? null) === ['goal' => 4, 'from' => mondayOf($thisWeek + 1)] && array_key_exists('weekly_goal_pending', $p) && $p['weekly_goal_pending'] === null,
            json_encode(array_intersect_key($p, array_flip(['weekly_goal_default', 'weekly_goal_default_pending', 'weekly_goal_pending']))));
        $v = newUser('agSetNone' . md5($zone));
        planOf($v['id'], 4);
        $p = profile($v, $zone);
        check("$zone: senza storia il default è quello della scheda (4) e niente in arrivo", ($p['weekly_goal_default'] ?? null) === 4 && array_key_exists('weekly_goal_default_pending', $p) && $p['weekly_goal_default_pending'] === null, json_encode($p['weekly_goal_default_pending'] ?? 'assente'));
    }

    echo "Gli endpoint che cambiano i giorni della scheda attiva o la scheda attiva registrano il cambio\n";
    foreach (ZONES as $zone) {
        $tz = ["X-Timezone: $zone"];
        $week = yearweek($zone);
        $riseRows = fn($from, $to) => isEarlyWeek($zone) ? [[0, $from], [$week, $to]] : [[0, $from], [$week + 1, $to]];

        // create_days.php: sale
        $u = newUser('agCD' . md5($zone));
        $plan = planOf($u['id'], 3);
        $r = api('POST', '/api/workout/create_days.php', $u, ['plan_id' => $plan, 'days' => [['name' => 'Nuovo']]], $tz);
        check("$zone: create_days 3 → 4: storia " . json_encode($riseRows(3, 4)), $r[0] === 201 && history($u['id']) === $riseRows(3, 4), "codice {$r[0]}: " . json_encode(history($u['id'])));
        check("$zone: create_days: la risposta dà l'obiettivo in vigore (" . (isEarlyWeek($zone) ? 4 : 3) . ")", ($r[1]['weekly_goal'] ?? null) === (isEarlyWeek($zone) ? 4 : 3), json_encode($r[1]['weekly_goal'] ?? null));
        // create_days.php su una scheda non attiva: niente
        $u = newUser('agCDin' . md5($zone));
        planOf($u['id'], 3);
        $other = planOf($u['id'], 2, 0);
        $r = api('POST', '/api/workout/create_days.php', $u, ['plan_id' => $other, 'days' => [['name' => 'Nuovo']]], $tz);
        check("$zone: create_days su una scheda non attiva: niente scritto", $r[0] === 201 && history($u['id']) === [], json_encode(history($u['id'])));

        // delete_day.php: scende
        $u = newUser('agDD' . md5($zone));
        $plan = planOf($u['id'], 4);
        $ids = dayIds($plan);
        $r = api('POST', '/api/workout/delete_day.php', $u, ['day_id' => $ids[1]], $tz);
        check("$zone: delete_day 4 → 3: storia [[0, 4], [$week, 3]]", $r[0] === 200 && history($u['id']) === [[0, 4], [$week, 3]], "codice {$r[0]}: " . json_encode(history($u['id'])));
        $p = profile($u, $zone);
        check("$zone: delete_day: weekly_goal_default 3, niente in arrivo", ($p['weekly_goal_default'] ?? null) === 3 && array_key_exists('weekly_goal_default_pending', $p) && $p['weekly_goal_default_pending'] === null);
        $u = newUser('agDDin' . md5($zone));
        planOf($u['id'], 3);
        $other = planOf($u['id'], 3, 0);
        $r = api('POST', '/api/workout/delete_day.php', $u, ['day_id' => dayIds($other)[0]], $tz);
        check("$zone: delete_day su una scheda non attiva: niente scritto", $r[0] === 200 && history($u['id']) === [], json_encode(history($u['id'])));

        // activate_plan.php: sale (3 → 5) e scende (5 → 2)
        $u = newUser('agAct' . md5($zone));
        planOf($u['id'], 3);
        $big = planOf($u['id'], 5, 0);
        $r = api('POST', '/api/workout/activate_plan.php', $u, ['plan_id' => $big], $tz);
        check("$zone: activate_plan 3 → 5: storia " . json_encode($riseRows(3, 5)), $r[0] === 200 && history($u['id']) === $riseRows(3, 5), "codice {$r[0]}: " . json_encode(history($u['id'])));
        $u = newUser('agActD' . md5($zone));
        planOf($u['id'], 5);
        $small = planOf($u['id'], 2, 0);
        $r = api('POST', '/api/workout/activate_plan.php', $u, ['plan_id' => $small], $tz);
        check("$zone: activate_plan 5 → 2: storia [[0, 5], [$week, 2]]", $r[0] === 200 && history($u['id']) === [[0, 5], [$week, 2]], "codice {$r[0]}: " . json_encode(history($u['id'])));
        $r = api('POST', '/api/workout/activate_plan.php', $u, ['plan_id' => $small], $tz);
        check("$zone: attivare la scheda già attiva: niente di nuovo", $r[0] === 200 && history($u['id']) === [[0, 5], [$week, 2]]);

        // create_plan.php: nasce attiva con 6 giorni (3 senza scheda → 6)
        $u = newUser('agCP' . md5($zone));
        $r = api('POST', '/api/workout/create_plan.php', $u, ['name' => 'Nuova', 'days' => array_map(fn($i) => ['name' => "G$i"], range(1, 6))], $tz);
        check("$zone: create_plan attiva con 6 giorni: storia " . json_encode($riseRows(3, 6)), $r[0] === 201 && history($u['id']) === $riseRows(3, 6), "codice {$r[0]}: " . json_encode(history($u['id'])));
        $u = newUser('agCPin' . md5($zone));
        planOf($u['id'], 4);
        $r = api('POST', '/api/workout/create_plan.php', $u, ['name' => 'Seconda', 'is_active' => false, 'days' => array_map(fn($i) => ['name' => "G$i"], range(1, 6))], $tz);
        check("$zone: create_plan non attiva: niente scritto", $r[0] === 201 && history($u['id']) === [], json_encode(history($u['id'])));
        $u = newUser('agCPTake' . md5($zone));
        planOf($u['id'], 4);
        $r = api('POST', '/api/workout/create_plan.php', $u, ['name' => 'Subentra', 'is_active' => true, 'days' => array_map(fn($i) => ['name' => "G$i"], range(1, 2))], $tz);
        check("$zone: create_plan attiva al posto di un'altra (4 → 2): storia [[0, 4], [$week, 2]]", $r[0] === 201 && history($u['id']) === [[0, 4], [$week, 2]], "codice {$r[0]}: " . json_encode(history($u['id'])));

        // delete_plan.php: la scheda attiva sparisce (5 → 3), una non attiva no
        $u = newUser('agDP' . md5($zone));
        $plan = planOf($u['id'], 5);
        $r = api('POST', '/api/workout/delete_plan.php', $u, ['plan_id' => $plan], $tz);
        check("$zone: delete_plan della scheda attiva (5 → 3): storia [[0, 5], [$week, 3]]", $r[0] === 200 && history($u['id']) === [[0, 5], [$week, 3]], "codice {$r[0]}: " . json_encode(history($u['id'])));
        $u = newUser('agDPin' . md5($zone));
        planOf($u['id'], 4);
        $other = planOf($u['id'], 6, 0);
        $r = api('POST', '/api/workout/delete_plan.php', $u, ['plan_id' => $other], $tz);
        check("$zone: delete_plan di una scheda non attiva: niente scritto", $r[0] === 200 && history($u['id']) === [], json_encode(history($u['id'])));

        // update_plan.php: nome e descrizione, mai i giorni né la scheda attiva
        $u = newUser('agUP' . md5($zone));
        $plan = planOf($u['id'], 4);
        $r = api('POST', '/api/workout/update_plan.php', $u, ['plan_id' => $plan, 'name' => 'Rinominata', 'is_active' => false], $tz);
        check("$zone: update_plan: niente scritto", $r[0] === 200 && history($u['id']) === [], json_encode(history($u['id'])));
    }

    echo "Discesa a metà settimana: la settimana già raggiunta si chiude subito\n";
    foreach (ZONES as $zone) {
        $tz = ["X-Timezone: $zone"];
        $week = yearweek($zone);
        // 3 allenamenti, scheda da 4 giorni: eliminare un giorno porta l'obiettivo a 3 e la settimana si chiude (+30 XP)
        $u = newUser('agClose' . md5($zone));
        $plan = planOf($u['id'], 4);
        workoutsInWeek($u['id'], $zone, 0, 3);
        $r = api('POST', '/api/workout/delete_day.php', $u, ['day_id' => dayIds($plan)[0]], $tz);
        $g = gamification($u['id']);
        check("$zone: 3 allenamenti e obiettivo che scende a 3: settimana chiusa nel registro con obiettivo 3", $r[0] === 200 && registry($u['id']) === [[$week, 3]], json_encode(registry($u['id'])));
        check("$zone: +30 XP e streak 1", $g !== null && (int) $g['total_xp'] === 30 && (int) $g['current_streak_weeks'] === 1 && (int) $g['last_completed_week'] === $week, json_encode($g));
        // 2 allenamenti: non è raggiunta, resta aperta
        $u = newUser('agOpen' . md5($zone));
        $plan = planOf($u['id'], 4);
        workoutsInWeek($u['id'], $zone, 0, 2);
        $r = api('POST', '/api/workout/delete_day.php', $u, ['day_id' => dayIds($plan)[0]], $tz);
        check("$zone: 2 allenamenti su 3: la settimana resta aperta e senza XP", $r[0] === 200 && registry($u['id']) === [] && (int) (gamification($u['id'])['total_xp'] ?? 0) === 0);
        // scheda attivata al posto di una più grande: stessa chiusura
        $u = newUser('agCloseAct' . md5($zone));
        planOf($u['id'], 5);
        $small = planOf($u['id'], 2, 0);
        workoutsInWeek($u['id'], $zone, 0, 2);
        $r = api('POST', '/api/workout/activate_plan.php', $u, ['plan_id' => $small], $tz);
        check("$zone: attivare una scheda da 2 giorni con 2 allenamenti fatti: settimana chiusa con obiettivo 2", $r[0] === 200 && registry($u['id']) === [[$week, 2]] && (int) gamification($u['id'])['total_xp'] === 30, json_encode(registry($u['id'])));
        // una salita non chiude né riapre nulla
        $u = newUser('agRiseKeep' . md5($zone));
        $plan = planOf($u['id'], 3);
        workoutsInWeek($u['id'], $zone, 0, 3);
        $r = api('POST', '/api/workout/create_days.php', $u, ['plan_id' => $plan, 'days' => [['name' => 'Nuovo']]], $tz);
        check("$zone: una salita (3 → 4) con 3 allenamenti fatti non chiude la settimana", $r[0] === 201 && registry($u['id']) === [], json_encode(registry($u['id'])));
    }

    echo "Account senza registro: si ricostruisce prima del cambio, con l'obiettivo di prima\n";
    foreach (ZONES as $zone) {
        $tz = ["X-Timezone: $zone"];
        $week = yearweek($zone);
        $u = newUser('agReg' . md5($zone));
        $plan = planOf($u['id'], 4);
        foreach ([1, 2, 3, 4] as $weeksAgo) {
            workoutsInWeek($u['id'], $zone, $weeksAgo, 4);
        }
        workoutsInWeek($u['id'], $zone, 0, 3);
        sql("INSERT INTO gym_user_gamification (user_id, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 0, 0, NULL, NULL)", [$u['id']]);
        $r = api('POST', '/api/workout/delete_day.php', $u, ['day_id' => dayIds($plan)[0]], $tz);
        $expected = array_map(fn($w) => [yearweek($zone, "-$w weeks"), 4], [4, 3, 2, 1]);
        $expected[] = [$week, 3];
        check("$zone: le 4 settimane passate da 4 allenamenti restano chiuse con 4 e questa si chiude con 3", $r[0] === 200 && registry($u['id']) === $expected, json_encode(registry($u['id'])));
        $g = gamification($u['id']);
        check("$zone: streak 5 e +30 XP solo per questa settimana (la ricostruzione non dà XP)", (int) $g['current_streak_weeks'] === 5 && (int) $g['total_xp'] === 30, json_encode($g));
    }

    echo "Richieste contemporanee sulla scheda attiva: niente stalli, la storia finisce coerente\n";
    $exercise = (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1");
    for ($round = 1; $round <= 4; $round++) {
        $u = newUser("agPar$round");
        $a = planOf($u['id'], 4);
        $b = planOf($u['id'], 2, 0);
        workoutsInWeek($u['id'], 'Europe/Rome', 0, 2);
        $ids = dayIds($a);
        $start = microtime(true) + 1.0;
        $jobs = [
            'create_days' => ['/api/workout/create_days.php', ['plan_id' => $a, 'days' => [['name' => 'Più']]]],
            'delete_day' => ['/api/workout/delete_day.php', ['day_id' => $ids[0]]],
            'activate' => ['/api/workout/activate_plan.php', ['plan_id' => $b]],
            'create_plan' => ['/api/workout/create_plan.php', ['name' => 'Altra', 'is_active' => true, 'days' => [['name' => 'X'], ['name' => 'Y'], ['name' => 'Z']]]],
            'settings' => ['/api/user/update_settings.php', ['weekly_goal' => 2]],
            'record' => ['/api/workout/record_workout.php', ['workout_records' => [['exercise_id' => $exercise, 'exercise_name' => 'A', 'set_number' => 1, 'weight' => 50, 'reps' => '8']]]],
        ];
        $handles = [];
        foreach ($jobs as $name => [$path, $body]) {
            $handles[$name] = startPost(PORT_A, $path, $body, $u, $start, 60);
        }
        $codes = [];
        foreach ($handles as $name => $handle) {
            $codes[$name] = waitPost($handle)[0];
        }
        $failed = array_filter($codes, fn($c) => $c !== 200 && $c !== 201);
        check("giro $round: sei richieste insieme, nessun errore (né 503 né stallo)", $failed === [], json_encode($codes));
        $last = rows("SELECT goal FROM gym_auto_goal_changes WHERE user_id = ? ORDER BY from_yearweek DESC LIMIT 1", [$u['id']]);
        check("giro $round: l'ultimo valore della storia è quello della scheda attiva (" . planGoal($u['id']) . ")", $last === [] ? true : (int) $last[0]['goal'] === planGoal($u['id']), json_encode(history($u['id'])) . ' scheda ' . planGoal($u['id']));
        check("giro $round: una sola scheda attiva", (int) scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE user_id = ? AND is_active = 1", [$u['id']]) === 1);
    }
}

if ($phase === 'past') {
    $exercise = (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1");
    // Salvataggio in ritardo (backdated) sulla domenica della settimana scorsa, ore 12 del fuso $zone
    $lateSave = function ($user, $zone) use ($exercise) {
        $sunday = (new DateTime('monday this week', new DateTimeZone($zone)))->modify('-1 day')->format('Y-m-d');
        return api('POST', '/api/workout/record_workout.php', $user, [
            'workout_records' => [['exercise_id' => $exercise, 'exercise_name' => 'A', 'set_number' => 1, 'weight' => 50, 'reps' => '8']],
            'backdated' => true, 'start_time' => $sunday . 'T12:00:00', 'ended_at' => $sunday . 'T12:45:00', 'time_zone' => $zone,
        ], ["X-Timezone: $zone"]);
    };
    // Storia automatica scritta a mano: [[from_yearweek, goal], ...]
    $setHistory = function ($userId, array $rowsToWrite) {
        foreach ($rowsToWrite as [$from, $goal]) {
            sql("INSERT INTO gym_auto_goal_changes (user_id, from_yearweek, goal) VALUES (?, ?, ?)", [$userId, $from, $goal]);
        }
    };

    echo "Salvataggio in ritardo nella settimana prima di un cambio\n";
    foreach (ZONES as $zone) {
        $tz = ["X-Timezone: $zone"];
        $week = yearweek($zone);
        $prev = yearweek($zone, '-1 week');

        // L'obiettivo è salito a 4 da questa settimana: la settimana scorsa valeva 3, e con 3 allenamenti si chiude
        $u = newUser('agLateUp' . md5($zone));
        planOf($u['id'], 4);
        registryBuilt($u['id']);
        $setHistory($u['id'], [[0, 3], [$week, 4]]);
        workoutsInWeek($u['id'], $zone, 1, 2);
        [$code, $res] = $lateSave($u, $zone);
        check("$zone: salita a 4 da questa settimana, 3 allenamenti la settimana scorsa: 201", $code === 201, "codice $code: " . json_encode($res));
        check("$zone: la settimana scorsa si chiude con il suo obiettivo (3), non con quello di oggi (4)", registry($u['id']) === [[$prev, 3]], json_encode(registry($u['id'])));
        check("$zone: serie di 1 settimana e +30 XP di chiusura", (int) (gamification($u['id'])['current_streak_weeks'] ?? 0) === 1 && (int) gamification($u['id'])['total_xp'] >= 30, json_encode(gamification($u['id'])));

        // L'obiettivo è sceso a 3 da questa settimana: la settimana scorsa valeva 4, e con 3 allenamenti non si chiude
        $u = newUser('agLateDown' . md5($zone));
        planOf($u['id'], 3);
        registryBuilt($u['id']);
        $setHistory($u['id'], [[0, 4], [$week, 3]]);
        workoutsInWeek($u['id'], $zone, 1, 2);
        [$code, $res] = $lateSave($u, $zone);
        check("$zone: sceso a 3 da questa settimana, 3 allenamenti la settimana scorsa (valeva 4): 201 e resta aperta", $code === 201 && registry($u['id']) === [], "codice $code: " . json_encode(registry($u['id'])));
        // Con un quarto allenamento invece sì, con il suo obiettivo (4)
        workoutsInWeek($u['id'], $zone, 1, 1);
        [$code, $res] = $lateSave($u, $zone);
        check("$zone: con un allenamento in più la settimana scorsa si chiude con il suo obiettivo (4)", $code === 201 && registry($u['id']) === [[$prev, 4]], "codice $code: " . json_encode(registry($u['id'])));
    }

    echo "Cambio data verso una settimana con un obiettivo diverso\n";
    foreach (ZONES as $zone) {
        $week = yearweek($zone);
        $prev = yearweek($zone, '-1 week');
        $moveTo = function ($user, $workoutId, $weeksAgo, $dayOffset) use ($zone) {
            $d = (new DateTime('monday this week', new DateTimeZone($zone)))->modify("-$weeksAgo weeks")->modify("+$dayOffset days");
            return api('POST', '/api/workout_history/update_date.php', $user, ['id' => $workoutId, 'new_date' => $d->format('Y-m-d')], ["X-Timezone: $zone"]);
        };

        // Obiettivo salito a 4 da questa settimana: spostare un allenamento nella settimana scorsa (3 con questo) la chiude, valeva 3
        $u = newUser('agMoveUp' . md5($zone));
        planOf($u['id'], 4);
        registryBuilt($u['id']);
        $setHistory($u['id'], [[0, 3], [$week, 4]]);
        workoutsInWeek($u['id'], $zone, 1, 2);
        workoutsInWeek($u['id'], $zone, 2, 1);
        $workoutId = (int) scalar("SELECT id FROM gym_workout_history WHERE user_id = ? ORDER BY date LIMIT 1", [$u['id']]);
        [$code, $res] = $moveTo($u, $workoutId, 1, 4);
        check("$zone: spostare un allenamento nella settimana scorsa (3 con questo): 200", $code === 200, "codice $code: " . json_encode($res));
        check("$zone: la settimana scorsa si chiude con il suo obiettivo (3), non con quello di oggi (4)", registry($u['id']) === [[$prev, 3]], json_encode(registry($u['id'])));

        // Obiettivo sceso a 3 da questa settimana: la settimana scorsa valeva 4; con 3 allenamenti spostati dentro la stessa settimana non si chiude
        $u = newUser('agMoveDown' . md5($zone));
        planOf($u['id'], 3);
        registryBuilt($u['id']);
        $setHistory($u['id'], [[0, 4], [$week, 3]]);
        workoutsInWeek($u['id'], $zone, 1, 3);
        $workoutId = (int) scalar("SELECT id FROM gym_workout_history WHERE user_id = ? ORDER BY date DESC LIMIT 1", [$u['id']]);
        [$code, $res] = $moveTo($u, $workoutId, 1, 5);
        check("$zone: spostare di giorno un allenamento della settimana scorsa (3, valeva 4): 200 e resta aperta", $code === 200 && registry($u['id']) === [], "codice $code: " . json_encode(registry($u['id'])));
    }

    echo "Allenamento tolto da una settimana chiusa dopo che l'obiettivo è sceso\n";
    foreach (ZONES as $zone) {
        $week = yearweek($zone);
        $prev = yearweek($zone, '-1 week');
        $u = newUser('agRemove' . md5($zone));
        planOf($u['id'], 3);
        $setHistory($u['id'], [[0, 4], [$week, 3]]);
        workoutsInWeek($u['id'], $zone, 1, 4);
        sql("INSERT INTO gym_user_gamification (user_id, total_xp, level, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 30, 1, 1, 1, ?, 0)
             ON DUPLICATE KEY UPDATE total_xp = 30, current_streak_weeks = 1, longest_streak_weeks = 1, last_completed_week = VALUES(last_completed_week), streak_floor_weeks = 0", [$u['id'], $prev]);
        sql("INSERT INTO gym_streak_weeks (user_id, yearweek, goal) VALUES (?, ?, 4)", [$u['id'], $prev]);
        $workoutId = (int) scalar("SELECT id FROM gym_workout_history WHERE user_id = ? ORDER BY date DESC LIMIT 1", [$u['id']]);
        [$code, $res] = api('POST', '/api/workout_history/delete.php', $u, ['id' => $workoutId], ["X-Timezone: $zone"]);
        check("$zone: tolto un allenamento da una settimana chiusa a 4 (ne restano 3, oggi l'obiettivo è 3): 200", $code === 200, "codice $code: " . json_encode($res));
        check("$zone: la settimana si riapre (vale il suo obiettivo, 4), -30 XP e serie azzerata", registry($u['id']) === [] && (int) gamification($u['id'])['total_xp'] === 0 && (int) gamification($u['id'])['current_streak_weeks'] === 0, json_encode(gamification($u['id'])) . json_encode(registry($u['id'])));

        // Obiettivo di quella settimana 3: con 3 allenamenti resta chiusa anche se oggi l'obiettivo è 4
        $u = newUser('agRemoveKeep' . md5($zone));
        planOf($u['id'], 4);
        $setHistory($u['id'], [[0, 3], [$week, 4]]);
        workoutsInWeek($u['id'], $zone, 1, 4);
        sql("INSERT INTO gym_user_gamification (user_id, total_xp, level, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 30, 1, 1, 1, ?, 0)
             ON DUPLICATE KEY UPDATE total_xp = 30, current_streak_weeks = 1, longest_streak_weeks = 1, last_completed_week = VALUES(last_completed_week), streak_floor_weeks = 0", [$u['id'], $prev]);
        sql("INSERT INTO gym_streak_weeks (user_id, yearweek, goal) VALUES (?, ?, 3)", [$u['id'], $prev]);
        $workoutId = (int) scalar("SELECT id FROM gym_workout_history WHERE user_id = ? ORDER BY date DESC LIMIT 1", [$u['id']]);
        [$code] = api('POST', '/api/workout_history/delete.php', $u, ['id' => $workoutId], ["X-Timezone: $zone"]);
        check("$zone: chiusa a 3 con 4 allenamenti, ne resta 3 e oggi l'obiettivo è 4: resta chiusa (vale quello di quella settimana)", $code === 200 && registry($u['id']) === [[$prev, 3]], json_encode(registry($u['id'])));
    }

    echo "Ricostruzione del registro con un cambio negli ultimi 30 giorni\n";
    foreach (ZONES as $zone) {
        $week = yearweek($zone);
        $w = fn($ago) => yearweek($zone, "-$ago weeks");
        $firstSave = function ($user) use ($zone, $exercise) {
            return api('POST', '/api/workout/record_workout.php', $user, ['workout_records' => [['exercise_id' => $exercise, 'exercise_name' => 'A', 'set_number' => 1, 'weight' => 50, 'reps' => '8']], 'time_zone' => $zone], ["X-Timezone: $zone"]);
        };
        // Salito a 4 due settimane fa: 3 allenamenti tre settimane fa chiudono (valeva 3), 3 una settimana fa no (valeva 4)
        $u = newUser('agRebuildUp' . md5($zone));
        planOf($u['id'], 4);
        $setHistory($u['id'], [[0, 3], [$w(2), 4]]);
        workoutsInWeek($u['id'], $zone, 3, 3);
        workoutsInWeek($u['id'], $zone, 1, 3);
        sql("INSERT INTO gym_user_gamification (user_id, streak_floor_weeks) VALUES (?, NULL)", [$u['id']]);
        [$code, $res] = $firstSave($u);
        check("$zone: salito a 4 due settimane fa: il registro si ricostruisce con 3 settimane fa a 3 e basta", $code === 201 && registry($u['id']) === [[$w(3), 3]], "codice $code: " . json_encode(registry($u['id'])));
        // Sceso a 3 due settimane fa: 3 allenamenti tre settimane fa non chiudono (valeva 4), 3 una settimana fa sì
        $u = newUser('agRebuildDown' . md5($zone));
        planOf($u['id'], 3);
        $setHistory($u['id'], [[0, 4], [$w(2), 3]]);
        workoutsInWeek($u['id'], $zone, 3, 3);
        workoutsInWeek($u['id'], $zone, 1, 3);
        sql("INSERT INTO gym_user_gamification (user_id, streak_floor_weeks) VALUES (?, NULL)", [$u['id']]);
        [$code, $res] = $firstSave($u);
        check("$zone: sceso a 3 due settimane fa: il registro si ricostruisce con una settimana fa a 3 e basta", $code === 201 && registry($u['id']) === [[$w(1), 3]], "codice $code: " . json_encode(registry($u['id'])));
        // Serie in corso: ogni settimana con il suo obiettivo (min fra il suo obiettivo e gli allenamenti fatti)
        $u = newUser('agRebuildRun' . md5($zone));
        planOf($u['id'], 4);
        $setHistory($u['id'], [[0, 3], [$w(1), 4]]);
        workoutsInWeek($u['id'], $zone, 2, 4);
        workoutsInWeek($u['id'], $zone, 1, 4);
        sql("INSERT INTO gym_user_gamification (user_id, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 2, 2, ?, NULL)", [$u['id'], $w(1)]);
        [$code, $res] = $firstSave($u);
        check("$zone: serie in corso di 2 settimane: ognuna con il suo obiettivo (3 e 4), non con quello di oggi", $code === 201 && registry($u['id']) === [[$w(2), 3], [$w(1), 4]], "codice $code: " . json_encode(registry($u['id'])));
    }

    echo "Export dei dati\n";
    $u = newUser('agExport');
    $plan = planOf($u['id'], 3);
    $setHistory($u['id'], [[0, 3], [202651, 4], [202701, 5]]);
    [$code, $res] = api('GET', '/api/user/export.php', $u);
    $entry = $res['gamification']['auto_weekly_goal_changes'] ?? null;
    check('export: auto_weekly_goal_changes accanto a weekly_goal_changes', $code === 200 && is_array($entry) && array_key_exists('weekly_goal_changes', $res['gamification'] ?? []), "codice $code");
    check('export: il valore di prima del primo cambio ha from null, poi i lunedì (2026-12-14 e 2027-01-04)',
        $entry === [['from' => null, 'goal' => 3], ['from' => '2026-12-14', 'goal' => 4], ['from' => '2027-01-04', 'goal' => 5]], json_encode($entry));
    $v = newUser('agExportNone');
    [$code, $res] = api('GET', '/api/user/export.php', $v);
    check('export: chi non ha storia ha una lista vuota', $code === 200 && ($res['gamification']['auto_weekly_goal_changes'] ?? null) === [], json_encode($res['gamification']['auto_weekly_goal_changes'] ?? 'assente'));
}

finishTest();
