<?php
// Eseguito da tests/add_day.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Aggiungere giorni a una scheda che ne ha già (workout/create_days.php): i giorni nuovi vanno dopo l'ultimo
// presente, i nomi si controllano come in create_plan.php, il tetto del livello e la sola lettura valgono come
// prima, il campo facoltativo keep_weekly_goal lascia com'è l'obiettivo settimanale automatico, e
// workout/read_plans.php ed export.php ordinano i giorni anche per id. Avvia il server integrato di PHP sul
// backend (4 processi, per le richieste contemporanee) e chiama gli endpoint veri; la regola dell'obiettivo
// si prova anche direttamente, con «adesso» fissato, nei quattro fusi.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require $backend . '/lib/workout_gamification.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';
require __DIR__ . '/lib/lock_test.php';

const PORT_A = 8095;
const ZONES = ['UTC', 'Europe/Rome', 'America/Los_Angeles', 'Asia/Tokyo'];

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/ad-a.log', ['PHP_CLI_SERVER_WORKERS' => '4']);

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
// Account di prova (Gratis se $tier è 'free': 4 giorni per scheda). Ritorna ['id' =>, 'bearer' =>]
function newUser($name, $tier = 'free')
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, ?)",
        [$name, "$name@example.test", password_hash('Prova!AddDay2026', PASSWORD_DEFAULT), $tier]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda con i giorni di $names (day_order 1..n). Ritorna l'id della scheda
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
function daysOf($planId)
{
    return array_map(fn($r) => [$r['name'], (int) $r['day_order']],
        rows("SELECT name, day_order FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]));
}
function dayCount($planId)
{
    return (int) scalar("SELECT COUNT(*) FROM gym_workout_days WHERE plan_id = ?", [$planId]);
}
// Ids dei giorni di una scheda, nell'ordine
function dayIds($planId)
{
    return array_map('intval', array_column(rows("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]), 'id'));
}
function addDays($user, $planId, array $names, array $extra = [], array $headers = [])
{
    return api('POST', '/api/workout/create_days.php', $user, ['plan_id' => $planId, 'days' => array_map(fn($n) => ['name' => $n], $names)] + $extra, $headers);
}
function yearweek($zone, $modify = 'now')
{
    return (int) (new DateTime($modify, new DateTimeZone($zone)))->format('oW');
}
function changes($userId)
{
    return array_map(fn($r) => [(int) $r['from_yearweek'], $r['goal'] === null ? null : (int) $r['goal']],
        rows("SELECT from_yearweek, goal FROM gym_weekly_goal_changes WHERE user_id = ? ORDER BY from_yearweek", [$userId]));
}
// Storia dell'obiettivo automatico (gym_auto_goal_changes): 0 è il valore di prima del primo cambio
function autoHistory($userId)
{
    return array_map(fn($r) => [(int) $r['from_yearweek'], (int) $r['goal']],
        rows("SELECT from_yearweek, goal FROM gym_auto_goal_changes WHERE user_id = ? ORDER BY from_yearweek", [$userId]));
}
// Una salita vale da questa settimana se fatta di lunedì o martedì, altrimenti dal lunedì dopo
function isEarlyWeek($zone)
{
    return (int) (new DateTime('now', new DateTimeZone($zone)))->format('N') <= 2;
}
// I casi che leggono «adesso» dal server (settimana, lunedì o martedì) e lo confrontano con quello letto dal test non
// possono stare a cavallo della mezzanotte del fuso $zone: se mancano meno di $margin secondi, si aspetta che passi
function settleClock($zone, $margin = 90)
{
    $now = new DateTime('now', new DateTimeZone($zone));
    $left = (clone $now)->modify('tomorrow')->getTimestamp() - $now->getTimestamp();
    if ($left <= $margin) {
        sleep($left + 2);
    }
}
// $n allenamenti nella settimana di $weeksAgo settimane fa (da lunedì), nel fuso di Roma
function workoutsInWeek($userId, $weeksAgo, $n = 3)
{
    $d = new DateTime('monday this week 12:00', new DateTimeZone('Europe/Rome'));
    $d->modify("-$weeksAgo weeks");
    for ($i = 0; $i < $n; $i++) {
        sql("INSERT INTO gym_workout_history (user_id, date) VALUES (?, ?)", [$userId, $d->format('Y-m-d H:i:s')]);
        $d->modify('+1 day');
    }
}
function setChange($userId, $yearweek, $goal)
{
    sql("INSERT INTO gym_weekly_goal_changes (user_id, from_yearweek, goal) VALUES (?, ?, ?)", [$userId, $yearweek, $goal]);
}

echo "Dopo l'ultimo giorno presente\n";
settleClock('Europe/Rome');
$a = newUser('adA');
$plan = newPlan($a['id'], ['Giorno 1', 'Giorno 2', 'Giorno 3']);
[$code, $res] = addDays($a, $plan, ['Giorno 4']);
check('3 giorni + 1: 201 con message, days e weekly_goal', $code === 201 && isset($res['message']) && is_array($res['days'] ?? null) && array_key_exists('weekly_goal', $res), "codice $code: " . json_encode($res));
check('il giorno nuovo ha ordine 4 e il nome dato, nella risposta con id, name e day_order',
    count($res['days'] ?? []) === 1 && array_keys($res['days'][0] ?? []) === ['id', 'name', 'day_order']
    && $res['days'][0]['name'] === 'Giorno 4' && (int) $res['days'][0]['day_order'] === 4
    && (int) $res['days'][0]['id'] === (int) scalar("SELECT id FROM gym_workout_days WHERE plan_id = ? AND day_order = 4", [$plan]), json_encode($res['days'] ?? null));
check('nel database: i tre giorni di prima e il quarto', daysOf($plan) === [['Giorno 1', 1], ['Giorno 2', 2], ['Giorno 3', 3], ['Giorno 4', 4]], json_encode(daysOf($plan)));
// Senza X-Timezone vale Roma: la salita da 3 a 4 vale subito di lunedì e martedì, altrimenti dal lunedì dopo
$goalNow = isEarlyWeek('Europe/Rome') ? 4 : 3;
check("weekly_goal è un intero: l'obiettivo in vigore ($goalNow: 4 giorni, ma la salita vale da lunedì dopo se non è lunedì o martedì)", ($res['weekly_goal'] ?? null) === $goalNow, json_encode($res['weekly_goal'] ?? null));

echo "Scheda vuota: come per i client che creano la scheda con due richieste\n";
$b = newUser('adB');
$plan = newPlan($b['id'], []);
[$code, $res] = addDays($b, $plan, ['Giorno 1', 'Giorno 2', 'Giorno 3']);
check('scheda vuota + 3 giorni: 201 e ordini 1..3 nell\'ordine dato', $code === 201 && daysOf($plan) === [['Giorno 1', 1], ['Giorno 2', 2], ['Giorno 3', 3]]
    && array_map(fn($d) => (int) $d['day_order'], $res['days'] ?? []) === [1, 2, 3], "codice $code: " . json_encode($res));

echo "Dopo un'eliminazione\n";
$c = newUser('adC');
$plan = newPlan($c['id'], ['Primo', 'Secondo', 'Terzo']);
$second = (int) scalar("SELECT id FROM gym_workout_days WHERE plan_id = ? AND day_order = 2", [$plan]);
[$code] = api('POST', '/api/workout/delete_day.php', $c, ['day_id' => $second]);
check('eliminato il secondo di tre giorni', $code === 200 && daysOf($plan) === [['Primo', 1], ['Terzo', 2]], "codice $code");
[$code, $res] = addDays($c, $plan, ['Nuovo']);
check('il giorno aggiunto ha ordine 3', $code === 201 && daysOf($plan) === [['Primo', 1], ['Terzo', 2], ['Nuovo', 3]], "codice $code: " . json_encode(daysOf($plan)));

echo "Richieste contemporanee\n";
$d = newUser('adD', 'plus');
$plan = newPlan($d['id'], ['A', 'B', 'C']);
$res = parallelPost(PORT_A, '/api/workout/create_days.php', [
    ['plan_id' => $plan, 'days' => [['name' => 'X']]],
    ['plan_id' => $plan, 'days' => [['name' => 'Y']]],
    ['plan_id' => $plan, 'days' => [['name' => 'Z']]],
], $d);
$orders = array_map(fn($r) => (int) $r['day_order'], rows("SELECT day_order FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order", [$plan]));
check('tre richieste insieme: tutte 201', count(array_filter($res, fn($x) => $x[0] === 201)) === 3, json_encode($res));
check('tre richieste insieme: ordini 1..6, nessuno doppio', $orders === [1, 2, 3, 4, 5, 6], json_encode($orders));
$e = newUser('adE');
$plan = newPlan($e['id'], ['A', 'B', 'C']);
$res = parallelPost(PORT_A, '/api/workout/create_days.php', [
    ['plan_id' => $plan, 'days' => [['name' => 'X']]],
    ['plan_id' => $plan, 'days' => [['name' => 'Y']]],
], $e);
$codes = array_map(fn($x) => $x[0], $res);
sort($codes);
check('Gratis con 3 giorni e due richieste insieme: una 201 e una 409', $codes === [201, 409], json_encode($res));
check('Gratis: la scheda resta al tetto di 4 giorni', dayCount($plan) === 4, 'giorni ' . dayCount($plan));

echo "La scheda è bloccata mentre si aggiunge\n";
// Un'altra connessione tiene il blocco della scheda e aggiunge un giorno; la richiesta deve aspettare e, quando
// il blocco cade, vedere quel giorno: ordine 5 sul Plus, e sul Gratis il tetto già raggiunto
$holder = (new Database())->getConnection();
foreach (['plus' => 'adLockPlus', 'free' => 'adLockFree'] as $tier => $name) {
    $u = newUser($name, $tier);
    $plan = newPlan($u['id'], ['A', 'B', 'C']);
    $holder->beginTransaction();
    $holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$plan]);
    $pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $plan, 'days' => [['name' => 'Dopo']]], $u);
    sleep(2);
    check("$tier: la richiesta aspetta il blocco della scheda: ancora 3 giorni", dayCount($plan) === 3, 'giorni ' . dayCount($plan));
    $holder->prepare("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, 'Prima', 4)")->execute([$plan]);
    $holder->commit();
    [$code, $res] = waitPost($pending);
    if ($tier === 'plus') {
        check('plus: finito il blocco la richiesta vede il giorno di prima e va dopo (ordine 5)', $code === 201 && daysOf($plan)[4] === ['Dopo', 5] && dayCount($plan) === 5, "codice $code: " . json_encode(daysOf($plan)));
    } else {
        check('free: finito il blocco la richiesta vede il tetto raggiunto (409 too_many_days) e non crea niente', $code === 409 && ($res['code'] ?? '') === 'too_many_days' && dayCount($plan) === 4, "codice $code: " . json_encode($res));
    }
}

echo "Un'eliminazione non ancora confermata\n";
// Un'altra connessione fa quello che fa WorkoutDay::delete() (blocca la scheda, il giorno e i giorni della scheda, cancella,
// rinumera) e non conferma: la richiesta aspetta e, a conferma avvenuta, vede i giorni rimasti (nessun buco
// nell'ordine, e il tetto non conta il giorno eliminato)
foreach (['plus' => ['adDelPlus', 3], 'free' => ['adDelFree', 4]] as $tier => [$name, $present]) {
    $u = newUser($name, $tier);
    $plan = newPlan($u['id'], array_slice(['A', 'B', 'C', 'D'], 0, $present));
    $ids = dayIds($plan);
    $holder->beginTransaction();
    $holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$plan]);
    $holder->prepare("SELECT plan_id FROM gym_workout_days WHERE id = ? FOR UPDATE")->execute([$ids[1]]);
    $holder->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE")->execute([$plan]);
    $holder->prepare("DELETE FROM gym_workout_days WHERE id = ?")->execute([$ids[1]]);
    foreach (array_slice($ids, 2) as $i => $id) {
        $holder->prepare("UPDATE gym_workout_days SET day_order = ? WHERE id = ?")->execute([$i + 2, $id]);
    }
    $pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $plan, 'days' => [['name' => 'Dopo']]], $u);
    sleep(2);
    check("$tier: con l'eliminazione non confermata la richiesta aspetta: dall'altra connessione i giorni sono ancora $present", dayCount($plan) === $present, 'giorni ' . dayCount($plan));
    $holder->commit();
    [$code, $res] = waitPost($pending);
    $remaining = array_values(array_diff(array_slice(['A', 'B', 'C', 'D'], 0, $present), ['B']));
    $expected = array_map(fn($n, $i) => [$n, $i + 1], $remaining, array_keys($remaining));
    $expected[] = ['Dopo', $present];
    check("$tier: eliminato il secondo e confermato, il giorno nuovo è in fondo e gli ordini sono 1.." . $present, $code === 201 && daysOf($plan) === $expected, "codice $code: " . json_encode(daysOf($plan)) . ' atteso ' . json_encode($expected));
}

echo "Due utenti con una scheda vuota (stallo)\n";
// La connessione di prova fa per la scheda dell'altro utente il caso peggiore: utente, scheda e una lettura dei giorni
// che blocca (FOR UPDATE; in REPEATABLE READ prende un gap lock sulla scheda vuota) e resta aperta. L'endpoint legge i
// giorni senza blocco, quindi non prende nessun gap lock: il suo INSERT aspetta quello della connessione di prova, ma
// non lo ricambia, e l'INSERT della connessione di prova deve riuscire (niente 1213 «Deadlock found»); poi la richiesta finisce
$a = newUser('adDlA');
$b = newUser('adDlB');
$planA = newPlan($a['id'], []);
$planB = newPlan($b['id'], []);
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute([$b['id']]);
$holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE")->execute([$planB, $b['id']]);
$holder->prepare("SELECT COUNT(*), COALESCE(MAX(day_order), 0) FROM gym_workout_days WHERE plan_id = ? FOR UPDATE")->execute([$planB]);
$pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $planA, 'days' => [['name' => 'Giorno 1']]], $a);
sleep(2);
$errorCode = holderCommit($holder, function () use ($holder, $planB) {
    $holder->prepare("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, 'Giorno 1', 1)")->execute([$planB]);
});
check('l\'INSERT dell\'altra connessione riesce, senza errore 1213 (Deadlock found)', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('la richiesta finisce con 201 e il giorno 1', $code === 201 && daysOf($planA) === [['Giorno 1', 1]], "codice $code: " . json_encode($res));

echo "Attivare una scheda mentre si aggiunge un giorno con keep_weekly_goal (stallo)\n";
// activate_plan blocca l'utente e poi la scheda: create_days deve prendere i blocchi nello stesso ordine
$a = newUser('adActU');
$planA = newPlan($a['id'], ['A', 'B', 'C']);
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute([$a['id']]);
$pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $planA, 'days' => [['name' => 'D']], 'keep_weekly_goal' => true], $a);
sleep(2);
check('con l\'utente bloccato da un\'attivazione la richiesta aspetta: ancora 3 giorni', dayCount($planA) === 3, 'giorni ' . dayCount($planA));
$errorCode = holderCommit($holder, function () use ($holder, $a, $planA) {
    $holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE")->execute([$planA, $a['id']]);
    $holder->prepare("UPDATE gym_workout_plans SET is_active = 1 WHERE id = ? AND user_id = ?")->execute([$planA, $a['id']]);
});
check('l\'attivazione prende la scheda senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('finita l\'attivazione la richiesta riesce: 201, 4 giorni, obiettivo fissato a 3', $code === 201 && dayCount($planA) === 4 && count(changes($a['id'])) === 1 && ($res['weekly_goal'] ?? null) === 3, "codice $code: " . json_encode($res) . ' ' . json_encode(changes($a['id'])));

echo "Eliminare un giorno mentre se ne aggiunge un altro\n";
// L'aggiunta (connessione di prova: utente, scheda, lettura dei giorni, come create_days.php) è in corso e non confermata:
// delete_day.php deve aspettare la scheda, poi rinumerare vedendo anche il giorno aggiunto (nessun buco nell'ordine)
$u = newUser('adDelAdd');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute([$u['id']]);
$holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE")->execute([$plan, $u['id']]);
$holder->prepare("SELECT COUNT(*), COALESCE(MAX(day_order), 0) FROM gym_workout_days WHERE plan_id = ?")->execute([$plan]);
$pending = startPost(PORT_A, '/api/workout/delete_day.php', ['day_id' => $ids[1]], $u);
sleep(2);
check('con la scheda bloccata da un\'aggiunta l\'eliminazione del giorno aspetta: ancora 3 giorni', dayCount($plan) === 3, 'giorni ' . dayCount($plan));
$errorCode = holderCommit($holder, function () use ($holder, $plan) {
    $holder->prepare("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, 'Nuovo', 4)")->execute([$plan]);
});
check('l\'aggiunta si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('finita l\'aggiunta l\'eliminazione riesce e gli ordini sono 1, 2, 3 (nessun buco)', $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['Nuovo', 3]], "codice $code: " . json_encode(daysOf($plan)));

echo "Eliminare lo stesso giorno due volte insieme\n";
// La connessione di prova fa quello che fa WorkoutDay::delete() sul giorno k (blocca l'utente, la scheda, il giorno e i giorni,
// cancella, rinumera) e non conferma; delete_day.php vero sullo stesso giorno aspetta. A conferma avvenuta il giorno non c'è
// più: 404, e gli ordini dei giorni rimasti sono 1..n
$u = newUser('adDelTwice');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
$holder->beginTransaction();
holdUserLock($holder, $u['id']);
$holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$plan]);
$holder->prepare("SELECT plan_id FROM gym_workout_days WHERE id = ? FOR UPDATE")->execute([$ids[1]]);
$holder->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE")->execute([$plan]);
$holder->prepare("DELETE FROM gym_workout_days WHERE id = ?")->execute([$ids[1]]);
$holder->prepare("UPDATE gym_workout_days SET day_order = 2 WHERE id = ?")->execute([$ids[2]]);
$pending = startPost(PORT_A, '/api/workout/delete_day.php', ['day_id' => $ids[1]], $u);
sleep(2);
check('la seconda eliminazione dello stesso giorno aspetta: dall\'altra connessione i giorni sono ancora 3', dayCount($plan) === 3, 'giorni ' . dayCount($plan));
$errorCode = holderCommit($holder, function () {});
check('la prima eliminazione si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code] = waitPost($pending);
check('la seconda trova il giorno già eliminato: 404, gli ordini restano 1, 2', $code === 404 && daysOf($plan) === [['A', 1], ['C', 2]], "codice $code: " . json_encode(daysOf($plan)));

echo "Aggiungere un giorno mentre si elimina la scheda\n";
// Come WorkoutPlan::delete: la riga dell'utente, le schede, DELETE con JOIN su esercizi e giorni, poi la scheda; la richiesta aspetta e trova la scheda eliminata
$u = newUser('adDelPlan');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$holder->beginTransaction();
holdUserLock($holder, $u['id']);
holdPlansLock($holder, $u['id'], $plan);
$holder->prepare("DELETE e FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ? AND p.id = ?")->execute([$u['id'], $plan]);
$holder->prepare("DELETE d FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ? AND p.id = ?")->execute([$u['id'], $plan]);
$pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $plan, 'days' => [['name' => 'Dopo']]], $u);
sleep(2);
$errorCode = holderCommit($holder, function () use ($holder, $plan, $u) {
    $holder->prepare("DELETE FROM gym_workout_plans WHERE id = ? AND user_id = ?")->execute([$plan, $u['id']]);
});
check('l\'eliminazione della scheda si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code] = waitPost($pending);
check('la richiesta trova la scheda eliminata: 404, nessun giorno', $code === 404 && dayCount($plan) === 0, "codice $code");

echo "Eliminare un giorno mentre si elimina la scheda\n";
$u = newUser('adDelDayPlan');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
$holder->beginTransaction();
holdUserLock($holder, $u['id']);
holdPlansLock($holder, $u['id'], $plan);
$holder->prepare("DELETE e FROM gym_workout_exercises e JOIN gym_workout_days d ON d.id = e.day_id JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ? AND p.id = ?")->execute([$u['id'], $plan]);
$holder->prepare("DELETE d FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ? AND p.id = ?")->execute([$u['id'], $plan]);
$pending = startPost(PORT_A, '/api/workout/delete_day.php', ['day_id' => $ids[1]], $u);
sleep(2);
$errorCode = holderCommit($holder, function () use ($holder, $plan, $u) {
    $holder->prepare("DELETE FROM gym_workout_plans WHERE id = ? AND user_id = ?")->execute([$plan, $u['id']]);
});
check('l\'eliminazione della scheda si conferma senza errore 1213 (contro delete_day)', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code] = waitPost($pending);
check('delete_day trova il giorno eliminato con la scheda: 404', $code === 404, "codice $code");

echo "Tetto del livello\n";
$f = newUser('adF');
$plan = newPlan($f['id'], ['A', 'B', 'C', 'D']);
[$code, $res] = addDays($f, $plan, ['E']);
ksort($res);
check('Gratis con 4 giorni: il quinto è 409 con il corpo intero (success, code, limit 4, testo del Gratis)', $code === 409
    && $res === ['code' => 'too_many_days', 'limit' => 4, 'message' => 'Una scheda può avere al massimo 4 giorni. Con Plus o Pro il limite è più alto.', 'success' => false], "codice $code: " . json_encode($res));
check('Gratis con 4 giorni: niente creato', dayCount($plan) === 4);
[$code, $res] = addDays($f, newPlan($f['id'], ['A', 'B', 'C']), ['D', 'E']);
check('Gratis con 3 giorni + 2: tutta la richiesta o niente (409)', $code === 409 && ($res['code'] ?? '') === 'too_many_days', "codice $code: " . json_encode($res));
$g = newUser('adG', 'plus');
$plan = newPlan($g['id'], array_map(fn($n) => "G$n", range(1, 13)));
[$code] = addDays($g, $plan, ['G14']);
check('Plus con 13 giorni: il quattordicesimo è 201', $code === 201 && dayCount($plan) === 14, "codice $code");
[$code, $res] = addDays($g, $plan, ['G15']);
ksort($res);
check('Plus con 14 giorni: il quindicesimo è 409 con il corpo intero (limit 14, testo senza il livello superiore)', $code === 409 && dayCount($plan) === 14
    && $res === ['code' => 'too_many_days', 'limit' => 14, 'message' => 'Una scheda può avere al massimo 14 giorni.', 'success' => false], "codice $code: " . json_encode($res));

echo "Sola lettura e proprietà\n";
$h = newUser('adH');
$plan = newPlan($h['id'], ['A', 'B', 'C', 'D', 'E']);
[$code, $res] = addDays($h, $plan, ['F']);
check('scheda in sola lettura (5 giorni sul Gratis): 409 plan_read_only', $code === 409 && ($res['code'] ?? '') === 'plan_read_only' && dayCount($plan) === 5, "codice $code: " . json_encode($res));
$other = newUser('adOther');
[$code] = addDays($other, $plan, ['X']);
check('scheda di un altro utente: 404 e niente creato', $code === 404 && dayCount($plan) === 5, "codice $code");
[$code] = addDays($other, 999999, ['X']);
check('scheda inesistente: 404', $code === 404, "codice $code");

echo "Nomi\n";
$i = newUser('adI');
$plan = newPlan($i['id'], ['A']);
$bad = [
    'nome mancante' => [['titolo' => 'B']],
    'nome vuoto' => [['name' => '']],
    'nome di soli spazi' => [['name' => '   ']],
    'nome numero' => [['name' => 7]],
    'nome array' => [['name' => ['x']]],
    'nome null' => [['name' => null]],
    'elemento che non è un oggetto' => ['B'],
    'uno buono e uno senza nome' => [['name' => 'B'], ['titolo' => 'C']],
    'days vuoto' => [],
    'days non array' => 'B',
];
foreach ($bad as $desc => $days) {
    [$code, $res] = api('POST', '/api/workout/create_days.php', $i, ['plan_id' => $plan, 'days' => $days]);
    check("$desc: 400 days_create_incomplete e niente creato", $code === 400 && ($res['message'] ?? '') === 'Impossibile creare i giorni di allenamento. Dati incompleti.' && dayCount($plan) === 1, "codice $code: " . json_encode($res));
}
[$code] = api('POST', '/api/workout/create_days.php', $i, ['days' => [['name' => 'B']]]);
check('senza plan_id: 400', $code === 400 && dayCount($plan) === 1, "codice $code");
[$code, $res] = addDays($i, $plan, ['  Con spazi  ']);
check('il nome si salva senza spazi ai lati, come in create_plan.php', $code === 201 && ($res['days'][0]['name'] ?? '') === 'Con spazi' && daysOf($plan)[1][0] === 'Con spazi', "codice $code: " . json_encode($res));

echo "Obiettivo settimanale: tetto a 7\n";
$j = newUser('adJ', 'plus');
$plan = newPlan($j['id'], array_map(fn($n) => "G$n", range(1, 7)));
[$code, $res] = addDays($j, $plan, ['G8']);
check('scheda attiva da 7 giorni + 1: 201 e obiettivo automatico 7', $code === 201 && ($res['weekly_goal'] ?? null) === 7, "codice $code: " . json_encode($res));
$plan2 = newPlan($j['id'], ['A'], 0);
[$code, $res] = addDays($j, $plan2, ['B']);
check('scheda non attiva: l\'obiettivo in risposta è quello della scheda attiva (7)', $code === 201 && ($res['weekly_goal'] ?? null) === 7, "codice $code: " . json_encode($res));

echo "Obiettivo settimanale: keep_weekly_goal\n";
foreach (ZONES as $zone) {
    settleClock($zone);
    $tz = ["X-Timezone: $zone"];
    $thisWeek = yearweek($zone);
    $nextWeek = yearweek($zone, '+1 week');

    $k = newUser('adKeep' . md5($zone));
    $plan = newPlan($k['id'], ['A', 'B', 'C']);
    [$code, $res] = addDays($k, $plan, ['D'], ['keep_weekly_goal' => true], $tz);
    check("$zone: con keep_weekly_goal l'obiettivo resta 3 e il giorno c'è", $code === 201 && ($res['weekly_goal'] ?? null) === 3 && dayCount($plan) === 4, "codice $code: " . json_encode($res));
    check("$zone: scritto come obiettivo scelto da questa settimana (non dal lunedì dopo)", changes($k['id']) === [[$thisWeek, 3]], json_encode(changes($k['id'])));
    $profile = api('GET', '/api/user/read.php', $k, null, $tz);
    $inForce = isEarlyWeek($zone) ? 4 : 3;
    check("$zone: user/read.php: weekly_goal 3 scelto, default $inForce (la salita a 4 vale " . (isEarlyWeek($zone) ? 'subito' : 'dal lunedì dopo') . ")", ($profile[1]['weekly_goal'] ?? null) === 3 && ($profile[1]['weekly_goal_default'] ?? null) === $inForce, json_encode(array_intersect_key($profile[1] ?? [], ['weekly_goal' => 1, 'weekly_goal_default' => 1])));

    $n = newUser('adNoKeep' . md5($zone));
    $plan = newPlan($n['id'], ['A', 'B', 'C']);
    [$code, $res] = addDays($n, $plan, ['D'], [], $tz);
    check("$zone: senza keep_weekly_goal l'obiettivo diventa 4 (" . (isEarlyWeek($zone) ? 'subito' : 'dal lunedì dopo, questa settimana resta 3') . ") e non si scrive nessun obiettivo scelto", $code === 201 && ($res['weekly_goal'] ?? null) === $inForce && changes($n['id']) === [], "codice $code: " . json_encode($res) . ' ' . json_encode(changes($n['id'])));
    $riseFrom = isEarlyWeek($zone) ? $thisWeek : $nextWeek;
    check("$zone: la storia dell'obiettivo automatico ricorda il 3 di prima e il 4 da $riseFrom", autoHistory($n['id']) === [[0, 3], [$riseFrom, 4]], json_encode(autoHistory($n['id'])));
}

$l = newUser('adL');
$plan = newPlan($l['id'], ['A', 'B', 'C']);
setChange($l['id'], yearweek('Europe/Rome', '-2 weeks'), 5);
[$code, $res] = addDays($l, $plan, ['D'], ['keep_weekly_goal' => true]);
check('obiettivo scelto in vigore (5): keep_weekly_goal non scrive niente e l\'obiettivo resta 5', $code === 201 && ($res['weekly_goal'] ?? null) === 5 && count(changes($l['id'])) === 1, "codice $code: " . json_encode($res) . ' ' . json_encode(changes($l['id'])));

$m = newUser('adM');
$plan = newPlan($m['id'], ['A', 'B', 'C'], 0);
newPlan($m['id'], ['X']);
[$code, $res] = addDays($m, $plan, ['D'], ['keep_weekly_goal' => true]);
check('scheda non attiva: keep_weekly_goal non scrive niente, l\'obiettivo è quello della scheda attiva (1)', $code === 201 && ($res['weekly_goal'] ?? null) === 1 && changes($m['id']) === [], "codice $code: " . json_encode($res));

$o = newUser('adO');
$plan = newPlan($o['id'], ['A', 'B', 'C']);
$nextWeek = yearweek('Europe/Rome', '+1 week');
setChange($o['id'], $nextWeek, 6);
[$code, $res] = addDays($o, $plan, ['D'], ['keep_weekly_goal' => true]);
check('un cambio già fissato per il lunedì dopo resta, e quello di adesso si aggiunge', $code === 201 && ($res['weekly_goal'] ?? null) === 3
    && count(changes($o['id'])) === 2 && in_array([$nextWeek, 6], changes($o['id']), true), "codice $code: " . json_encode($res) . ' ' . json_encode(changes($o['id'])));

$q = newUser('adQ');
$plan = newPlan($q['id'], ['A', 'B', 'C']);
[$code] = addDays($q, $plan, ['D'], ['keep_weekly_goal' => 'si']);
check('keep_weekly_goal che non è true: ignorato', $code === 201 && changes($q['id']) === [], "codice $code");

echo "keep_weekly_goal: utente senza registro delle settimane\n";
settleClock('Europe/Rome');
// Il registro si ricostruisce al primo uso (ensure_streak_registry) con l'obiettivo che ogni settimana aveva: le
// quattro settimane passate da 3 allenamenti restano raggiunte con o senza keep_weekly_goal, perché il passaggio a 4
// vale da questa settimana o dalla prossima, mai per le settimane già passate
foreach ([true, false] as $keep) {
    $u = newUser('adReg' . (int) $keep);
    $plan = newPlan($u['id'], ['A', 'B', 'C']);
    foreach ([1, 2, 3, 4] as $weeksAgo) {
        workoutsInWeek($u['id'], $weeksAgo);
    }
    sql("INSERT INTO gym_user_gamification (user_id, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 0, 0, NULL, NULL)", [$u['id']]);
    [$code, $res] = addDays($u, $plan, ['D'], $keep ? ['keep_weekly_goal' => true] : [], ['X-Timezone: Europe/Rome']);
    $label = $keep ? 'con keep_weekly_goal' : 'senza keep_weekly_goal (controllo)';
    $expectedGoal = $keep || !isEarlyWeek('Europe/Rome') ? 3 : 4;
    check("$label: 201 e obiettivo $expectedGoal", $code === 201 && ($res['weekly_goal'] ?? null) === $expectedGoal, "codice $code: " . json_encode($res));
    $gam = rows("SELECT * FROM gym_user_gamification WHERE user_id = ?", [$u['id']])[0];
    ensure_streak_registry($conn, $u['id'], $gam);
    $registry = rows("SELECT yearweek, goal FROM gym_streak_weeks WHERE user_id = ? ORDER BY yearweek", [$u['id']]);
    $streak = (int) scalar("SELECT current_streak_weeks FROM gym_user_gamification WHERE user_id = ?", [$u['id']]);
    $expected = array_map(fn($w) => ['yearweek' => yearweek('Europe/Rome', "-$w weeks"), 'goal' => 3], [4, 3, 2, 1]);
    check("$label: la ricostruzione del registro tiene le 4 settimane passate da 3 allenamenti, con obiettivo 3, e la serie è 4", $registry === $expected && $streak === 4, json_encode($registry) . " serie $streak");
}

echo "keep_weekly_goal: una settimana già chiusa\n";
settleClock('Europe/Rome');
// Chiusa a 3 su 3 (3 allenamenti questa settimana): aggiungere il quarto giorno porta a 4 l'obiettivo di chi non sceglie
// (subito se è lunedì o martedì, altrimenti dal lunedì dopo), non quello di chi tiene (3); in nessun caso la settimana
// si riapre né la serie scende
foreach ([false, true] as $keep) {
    $u = newUser('adClosed' . (int) $keep);
    $plan = newPlan($u['id'], ['A', 'B', 'C']);
    $week = yearweek('Europe/Rome');
    workoutsInWeek($u['id'], 0);
    sql("INSERT INTO gym_streak_weeks (user_id, yearweek, goal) VALUES (?, ?, 3)", [$u['id'], $week]);
    sql("INSERT INTO gym_user_gamification (user_id, current_streak_weeks, longest_streak_weeks, last_completed_week, streak_floor_weeks) VALUES (?, 1, 1, ?, 0)", [$u['id'], $week]);
    [$code, $res] = addDays($u, $plan, ['D'], $keep ? ['keep_weekly_goal' => true] : [], ['X-Timezone: Europe/Rome']);
    $label = $keep ? 'con keep_weekly_goal' : 'senza keep_weekly_goal';
    $expectedGoal = $keep || !isEarlyWeek('Europe/Rome') ? 3 : 4;
    check("$label: obiettivo in risposta $expectedGoal", $code === 201 && ($res['weekly_goal'] ?? null) === $expectedGoal, "codice $code: " . json_encode($res));
    check("$label: la settimana resta chiusa con il suo obiettivo 3 e la serie non scende",
        rows("SELECT yearweek, goal FROM gym_streak_weeks WHERE user_id = ?", [$u['id']]) === [['yearweek' => $week, 'goal' => 3]]
        && (int) scalar("SELECT current_streak_weeks FROM gym_user_gamification WHERE user_id = ?", [$u['id']]) === 1, json_encode(rows("SELECT yearweek, goal FROM gym_streak_weeks WHERE user_id = ?", [$u['id']])));
}

echo "keep_weekly_goal: un rifiuto o un errore non scrive l'obiettivo\n";
$r = newUser('adRefuse');
$plan = newPlan($r['id'], ['A', 'B', 'C', 'D']);
[$code, $res] = addDays($r, $plan, ['E'], ['keep_weekly_goal' => true]);
check('409 too_many_days con keep_weekly_goal: niente in gym_weekly_goal_changes e niente creato', $code === 409 && ($res['code'] ?? '') === 'too_many_days' && changes($r['id']) === [] && dayCount($plan) === 4, "codice $code: " . json_encode($res) . ' ' . json_encode(changes($r['id'])));
$r2 = newUser('adFail', 'plus');
$plan = newPlan($r2['id'], ['A', 'B', 'C']);
[$code, $res] = addDays($r2, $plan, [str_repeat('x', 300)], ['keep_weekly_goal' => true]);
check('503 (nome più lungo della colonna) con keep_weekly_goal: niente in gym_weekly_goal_changes e niente creato', $code === 503 && changes($r2['id']) === [] && dayCount($plan) === 3, "codice $code: " . json_encode($res) . ' ' . json_encode(changes($r2['id'])));

echo "Obiettivo settimanale: la regola, con «adesso» fissato\n";
// Giovedì 17 dicembre 2026 (settimana 202651), domenica 20 dicembre alle 23:30 e lunedì 14 alle 00:10, e nell'ultima
// settimana dell'anno (la 202653: mercoledì 30 dicembre e domenica 3 gennaio 2027 alle 23:30, la settimana dopo è la 202701),
// in ogni fuso: il cambio vale dalla settimana in corso, non dal lunedì dopo come un cambio di valore fatto a mano
// (goalChangeStartMonday)
foreach (ZONES as $zone) {
    foreach (['2026-12-17 14:00:00' => 'giovedì', '2026-12-20 23:30:00' => 'domenica sera', '2026-12-14 00:10:00' => 'lunedì',
              '2026-12-30 12:00:00' => 'mercoledì 30 dicembre', '2027-01-03 23:30:00' => 'domenica 3 gennaio sera'] as $when => $label) {
        $now = new DateTime($when, new DateTimeZone($zone));
        $u = newUser('adR' . md5($zone . $when));
        $plan = newPlan($u['id'], ['A', 'B', 'C']);
        keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 1, $now);
        $week = (int) $now->format('oW');
        $nextWeekYw = (int) (clone $now)->modify('+7 days')->format('oW');
        check("$zone, $label: obiettivo 3 scelto da questa settimana ($week), vale anche la settimana dopo",
            changes($u['id']) === [[$week, 3]] && (chosen_weekly_goals($conn, [$u['id']], $week)[$u['id']] ?? null) === 3
            && (chosen_weekly_goals($conn, [$u['id']], $nextWeekYw)[$u['id']] ?? null) === 3, json_encode(changes($u['id'])));
        keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 1, $now);
        check("$zone, $label: una seconda chiamata non cambia niente", changes($u['id']) === [[$week, 3]]);
    }
}
$now = new DateTime('2026-12-17 14:00:00', new DateTimeZone('UTC'));
$u = newUser('adS');
$plan = newPlan($u['id'], array_map(fn($n) => "G$n", range(1, 7)));
keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 1, $now);
check('già 7 giorni: l\'obiettivo non cambierebbe, niente scritto', changes($u['id']) === []);
$u = newUser('adT');
$plan = newPlan($u['id'], ['A', 'B', 'C', 'D', 'E', 'F']);
keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 2, $now);
check('6 giorni + 2: da 6 a 7, resta 6', changes($u['id']) === [[202651, 6]], json_encode(changes($u['id'])));
$u = newUser('adU');
$plan = newPlan($u['id'], []);
keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 3, $now);
check('scheda attiva vuota + 3: da 3 (senza giorni) a 3, niente scritto', changes($u['id']) === []);
$u = newUser('adV');
$plan = newPlan($u['id'], ['A', 'B']);
setChange($u['id'], 202651, null);
keep_weekly_goal_for_new_days($conn, $u['id'], $plan, 1, $now);
check('un «torna al default» di questa settimana non è una scelta: si sostituisce con 2', changes($u['id']) === [[202651, 2]], json_encode(changes($u['id'])));

echo "Ordine stabile dei giorni\n";
$w = newUser('adW');
sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Doppi', 1)", [$w['id']]);
$plan = (int) $conn->lastInsertId();
foreach ([['Primo', 1], ['Secondo', 1], ['Terzo', 2], ['Quarto', 2], ['Quinto', 1]] as [$name, $order]) {
    sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $name, $order]);
}
[$code, $res] = api('GET', '/api/workout/read_plans.php', $w);
$names = array_map(fn($d) => $d['name'], $res['records'][0]['days'] ?? []);
check('read_plans.php: stesso day_order → ordine di id', $code === 200 && $names === ['Primo', 'Secondo', 'Quinto', 'Terzo', 'Quarto'], json_encode($names));
[$code, $res] = api('GET', '/api/user/export.php', $w);
$exported = [];
foreach ($res['workout_plans'] ?? $res['plans'] ?? [] as $p) {
    foreach ($p['days'] ?? [] as $d) {
        $exported[] = $d['name'];
    }
}
check('export.php: stesso day_order → ordine di id', $code === 200 && $exported === ['Primo', 'Secondo', 'Quinto', 'Terzo', 'Quarto'], "codice $code: " . json_encode($exported));

finishTest();
