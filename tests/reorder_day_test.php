<?php
// Eseguito da tests/reorder_day.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// Riordinare i giorni di una scheda (workout/reorder_day.php): un giorno scambia posto con il vicino, su o giù, e i
// giorni della scheda si rinumerano 1..n (anche da buchi e pareggi); primo «su» e ultimo «giù» non fanno niente. Cambia
// solo day_order: nomi, esercizi (restano con il loro giorno) e le altre schede restano. Il giorno deve essere di una
// scheda dell'utente (404) e la scheda non in sola lettura (409). Il giorno proposto per il prossimo allenamento (Home e
// Focus) segue il nuovo ordine. A due connessioni: la richiesta aspetta il blocco della scheda preso da
// un'eliminazione di giorno o da un'aggiunta in corso, due riordini insieme si mettono in fila, e un altro utente non
// la ferma né la manda in stallo (1213). Avvia il server integrato di PHP sul backend e chiama gli endpoint veri.
$backend = $argv[1];
require $backend . '/config/database.php';
require $backend . '/config/api_helpers.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8097;

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/ro-a.log', ['PHP_CLI_SERVER_WORKERS' => '4']);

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
        [$name, "$name@example.test", password_hash('Prova!ReorderDay2026', PASSWORD_DEFAULT), $tier]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
// Scheda con i giorni di $names; $orders dà il day_order di ognuno (di solito 1..n). Ritorna l'id della scheda
function newPlan($userId, array $names, $active = 1, ?array $orders = null)
{
    global $conn;
    sql("INSERT INTO gym_workout_plans (user_id, name, is_active) VALUES (?, 'Scheda', ?)", [$userId, $active]);
    $plan = (int) $conn->lastInsertId();
    foreach ($names as $i => $name) {
        sql("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, ?, ?)", [$plan, $name, $orders[$i] ?? $i + 1]);
    }
    return $plan;
}
// [nome, day_order] dei giorni della scheda, nell'ordine in cui il server li legge
function daysOf($planId)
{
    return array_map(fn($r) => [$r['name'], (int) $r['day_order']],
        rows("SELECT name, day_order FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id", [$planId]));
}
function names($planId)
{
    return array_column(daysOf($planId), 0);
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
function idOf($planId, $name)
{
    return (int) scalar("SELECT id FROM gym_workout_days WHERE plan_id = ? AND name = ?", [$planId, $name]);
}
// Righe intere dei giorni (id, scheda, nome, ordine) di tutto il database, escluse quelle di $planId
function otherDays($planId)
{
    return rows("SELECT id, plan_id, name, day_order FROM gym_workout_days WHERE plan_id <> ? ORDER BY id", [$planId]);
}
// Esegue $work sulla connessione di prova e conferma. Ritorna null se riesce, altrimenti il codice dell'errore MySQL
// (1213 = Deadlock found) dopo aver annullato la transazione
function holderCommit($holder, callable $work)
{
    try {
        $work();
        $holder->commit();
        return null;
    } catch (PDOException $e) {
        if ($holder->inTransaction()) {
            $holder->rollBack();
        }
        return $e->errorInfo[1] ?? $e->getCode();
    }
}
function moveDay($user, $dayId, $direction)
{
    return api('POST', '/api/workout/reorder_day.php', $user, ['day_id' => $dayId, 'direction' => $direction]);
}
function moveBody($dayId, $direction)
{
    return ['day_id' => $dayId, 'direction' => $direction];
}
// I giorni della risposta come [nome, day_order]
function responseDays($res)
{
    return array_map(fn($d) => [$d['name'], (int) $d['day_order']], $res['days'] ?? []);
}
// I nomi dei giorni della scheda `$planId` come li rende read_plans.php
function readPlansNames($user, $planId)
{
    [$code, $res] = api('GET', '/api/workout/read_plans.php', $user);
    foreach ($res['records'] ?? [] as $plan) {
        if ((int) $plan['id'] === (int) $planId) {
            return array_map(fn($d) => $d['name'], $plan['days']);
        }
    }
    return "scheda assente (codice $code)";
}
// Il blocco della scheda e dei suoi giorni, come lo prende WorkoutDay::delete() e come lo deve prendere chi riordina:
// prima la scheda, poi (senza altro) i giorni ordinati. La transazione resta aperta
function holdPlanAndDays($holder, $planId)
{
    $holder->beginTransaction();
    $holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$planId]);
    $holder->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE")->execute([$planId]);
}

echo "Su e giù scambiano con il vicino\n";
$a = newUser('roA', 'plus');
$plan = newPlan($a['id'], ['A', 'B', 'C', 'D']);
$c = idOf($plan, 'C');
[$code, $res] = moveDay($a, $c, 'up');
check('C su: 200 con message e days', $code === 200 && is_string($res['message'] ?? null) && is_array($res['days'] ?? null), "codice $code: " . json_encode($res));
check('C su: A, C, B, D con ordini 1..4 nel database', daysOf($plan) === [['A', 1], ['C', 2], ['B', 3], ['D', 4]], json_encode(daysOf($plan)));
check('C su: la risposta porta i giorni nell\'ordine nuovo, ognuno con id, name e day_order', responseDays($res) === [['A', 1], ['C', 2], ['B', 3], ['D', 4]]
    && array_keys($res['days'][0] ?? []) === ['id', 'name', 'day_order'] && (int) $res['days'][1]['id'] === $c, json_encode($res['days'] ?? null));
check('read_plans.php rende i giorni nello stesso ordine', readPlansNames($a, $plan) === ['A', 'C', 'B', 'D'], json_encode(readPlansNames($a, $plan)));
[$code, $res] = moveDay($a, $c, 'down');
check('C giù: di nuovo A, B, C, D', $code === 200 && daysOf($plan) === [['A', 1], ['B', 2], ['C', 3], ['D', 4]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode(daysOf($plan)));
[$code, $res] = moveDay($a, idOf($plan, 'A'), 'down');
check('A giù: B, A, C, D', $code === 200 && names($plan) === ['B', 'A', 'C', 'D'] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode(daysOf($plan)));
[$code, $res] = moveDay($a, idOf($plan, 'D'), 'up');
check('D su: B, A, D, C', $code === 200 && names($plan) === ['B', 'A', 'D', 'C'], "codice $code: " . json_encode(daysOf($plan)));

echo "Primo «su» e ultimo «giù»\n";
$plan = newPlan($a['id'], ['A', 'B', 'C']);
[$code, $res] = moveDay($a, idOf($plan, 'A'), 'up');
check('il primo giorno «su»: 200 e niente cambia', $code === 200 && daysOf($plan) === [['A', 1], ['B', 2], ['C', 3]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode($res));
[$code, $res] = moveDay($a, idOf($plan, 'C'), 'down');
check('l\'ultimo giorno «giù»: 200 e niente cambia', $code === 200 && daysOf($plan) === [['A', 1], ['B', 2], ['C', 3]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode($res));
$plan = newPlan($a['id'], ['A', 'B'], 0, [2, 5]);
[$code, $res] = moveDay($a, idOf($plan, 'A'), 'up');
check('il primo «su» con ordini 2 e 5: 200 e non si scrive niente (restano 2 e 5)', $code === 200 && daysOf($plan) === [['A', 2], ['B', 5]], "codice $code: " . json_encode(daysOf($plan)));
$plan = newPlan($a['id'], ['Solo']);
[$code, $res] = moveDay($a, idOf($plan, 'Solo'), 'down');
check('un giorno solo: 200, niente cambia, la risposta ha quel giorno', $code === 200 && responseDays($res) === [['Solo', 1]], "codice $code: " . json_encode($res));

echo "Buchi e pareggi in day_order\n";
// A parità di day_order l'ordine è quello degli id (come in read_plans.php): 1, 1, 3 è A, B, C
$plan = newPlan($a['id'], ['A', 'B', 'C'], 0, [1, 1, 3]);
[$code, $res] = moveDay($a, idOf($plan, 'C'), 'up');
check('1, 1, 3 con C su: A, C, B con ordini 1, 2, 3', $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['B', 3]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode(daysOf($plan)));
$plan = newPlan($a['id'], ['A', 'B', 'C'], 0, [1, 1, 3]);
[$code, $res] = moveDay($a, idOf($plan, 'B'), 'down');
check('1, 1, 3 con B giù: A, C, B con ordini 1, 2, 3', $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['B', 3]], "codice $code: " . json_encode(daysOf($plan)));
$plan = newPlan($a['id'], ['A', 'B', 'C'], 0, [2, 5, 9]);
[$code, $res] = moveDay($a, idOf($plan, 'A'), 'down');
check('2, 5, 9 con A giù: B, A, C con ordini 1, 2, 3', $code === 200 && daysOf($plan) === [['B', 1], ['A', 2], ['C', 3]], "codice $code: " . json_encode(daysOf($plan)));
$plan = newPlan($a['id'], ['A', 'B', 'C'], 0, [2, 5, 9]);
[$code, $res] = moveDay($a, idOf($plan, 'C'), 'up');
check('2, 5, 9 con C su: A, C, B con ordini 1, 2, 3', $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['B', 3]], "codice $code: " . json_encode(daysOf($plan)));
$plan = newPlan($a['id'], ['A', 'B', 'C'], 0, [3, 3, 3]);
[$code, $res] = moveDay($a, idOf($plan, 'B'), 'up');
check('3, 3, 3 con B su: B, A, C con ordini 1, 2, 3', $code === 200 && daysOf($plan) === [['B', 1], ['A', 2], ['C', 3]], "codice $code: " . json_encode(daysOf($plan)));

echo "Cambia solo day_order\n";
$b = newUser('roB', 'plus');
$plan = newPlan($b['id'], ['A', 'B', 'C']);
$other = newPlan($b['id'], ['X', 'Y', 'Z'], 0);
sql("INSERT INTO gym_exercises (name, muscle_group) VALUES ('Panca piana', 'petto')");
$exercise = (int) $conn->lastInsertId();
foreach (dayIds($plan) as $i => $dayId) {
    foreach ([1, 2] as $k) {
        sql("INSERT INTO gym_workout_exercises (day_id, exercise_id, rest, position) VALUES (?, ?, 60, ?)", [$dayId, $exercise, $k]);
    }
}
$exercisesBefore = rows("SELECT id, day_id, exercise_id, rest, position FROM gym_workout_exercises WHERE day_id IN (SELECT id FROM gym_workout_days WHERE plan_id = ?) ORDER BY id", [$plan]);
$namesBefore = rows("SELECT id, name FROM gym_workout_days WHERE plan_id = ? ORDER BY id", [$plan]);
$othersBefore = otherDays($plan);
[$code] = moveDay($b, idOf($plan, 'B'), 'up');
$exercisesAfter = rows("SELECT id, day_id, exercise_id, rest, position FROM gym_workout_exercises WHERE day_id IN (SELECT id FROM gym_workout_days WHERE plan_id = ?) ORDER BY id", [$plan]);
check('B su: B, A, C', $code === 200 && names($plan) === ['B', 'A', 'C'], "codice $code: " . json_encode(daysOf($plan)));
check('nomi invariati (stessi id e stessi nomi)', rows("SELECT id, name FROM gym_workout_days WHERE plan_id = ? ORDER BY id", [$plan]) === $namesBefore);
check('gli esercizi di ogni giorno restano con il loro giorno, identici riga per riga (compreso position)', $exercisesBefore === $exercisesAfter && count($exercisesAfter) === 6);
check('i giorni dell\'altra scheda dello stesso utente (e di tutti gli altri) sono identici riga per riga', $othersBefore === otherDays($plan));

echo "Proprietà, sola lettura, dati e sessione\n";
$d = newUser('roD');
$plan = newPlan($d['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
$before = rows("SELECT id, plan_id, name, day_order FROM gym_workout_days ORDER BY id");
[$code, $res] = moveDay($a, $ids[1], 'up');
check('il giorno di un altro utente: 404 e ordine invariato', $code === 404 && rows("SELECT id, plan_id, name, day_order FROM gym_workout_days ORDER BY id") === $before, "codice $code: " . json_encode($res));
[$code] = moveDay($d, 999999, 'up');
check('un giorno che non c\'è: 404', $code === 404, "codice $code");
$ro = newUser('roRO');
$planRo = newPlan($ro['id'], ['A', 'B', 'C', 'D', 'E']);
[$code, $res] = moveDay($ro, idOf($planRo, 'C'), 'up');
check('scheda in sola lettura (5 giorni sul Gratis): 409 plan_read_only e ordine invariato', $code === 409 && ($res['code'] ?? '') === 'plan_read_only' && names($planRo) === ['A', 'B', 'C', 'D', 'E'], "codice $code: " . json_encode($res));
foreach (['left' => 'left', 'maiuscolo' => 'UP', 'vuota' => '', 'null' => null, 'numero' => 5, 'array' => ['up']] as $desc => $direction) {
    [$code, $res] = api('POST', '/api/workout/reorder_day.php', $d, ['day_id' => $ids[1], 'direction' => $direction]);
    check("direzione $desc: 400 con un testo e ordine invariato", $code === 400 && is_string($res['message'] ?? null) && $res['message'] !== '' && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
}
[$code, $res] = api('POST', '/api/workout/reorder_day.php', $d, ['day_id' => $ids[1]]);
check('direzione mancante: 400', $code === 400 && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/reorder_day.php', $d, ['direction' => 'up']);
check('day_id mancante: 400', $code === 400 && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/reorder_day.php', $d, ['day_id' => 0, 'direction' => 'up']);
check('day_id 0: 400', $code === 400, "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/reorder_day.php', $d, ['day_id' => 'abc', 'direction' => 'up']);
check('day_id che non è un numero: 404 e niente cambia', $code === 404 && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
[$code, $res] = api('POST', '/api/workout/reorder_day.php', null, moveBody($ids[1], 'up'));
check('senza sessione: 401 e ordine invariato', $code === 401 && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
[$code, $res] = api('GET', '/api/workout/reorder_day.php', $d);
check('con GET: 405 e ordine invariato', $code === 405 && names($plan) === ['A', 'B', 'C'], "codice $code: " . json_encode($res));
$en = newUser('roEn');
sql("UPDATE gym_users SET locale = 'en' WHERE id = ?", [$en['id']]);
$planEn = newPlan($en['id'], ['A', 'B']);
[$code, $res] = moveDay($en, idOf($planEn, 'B'), 'up');
check('lingua dell\'account inglese: il testo del 200 è in inglese', $code === 200 && ($res['message'] ?? '') === 'Day order updated.', "codice $code: " . json_encode($res));
[$code, $res] = moveDay($en, idOf($planEn, 'B'), 'left');
check('lingua dell\'account inglese: il testo del 400 è in inglese', $code === 400 && ($res['message'] ?? '') === 'Invalid direction. Use "up" or "down".', "codice $code: " . json_encode($res));

echo "Il giorno proposto segue il nuovo ordine\n";
// Ultimo allenamento fatto sul giorno A: il proposto è quello che viene dopo A. Home (dashboard.php next_day) e Focus
// (read_plans.php next_day_id) leggono la stessa regola, con i giorni in ordine (day_order, id)
$e = newUser('roE', 'plus');
$plan = newPlan($e['id'], ['A', 'B', 'C', 'D']);
sql("INSERT INTO gym_workout_history (user_id, date, day_id) VALUES (?, '2026-12-01 10:00:00', ?)", [$e['id'], idOf($plan, 'A')]);
$proposed = function () use ($e) {
    [$code, $plans] = api('GET', '/api/workout/read_plans.php', $e);
    [$code2, $dash] = api('GET', '/api/workout_stats/dashboard.php', $e);
    return [(int) ($plans['next_day_id'] ?? 0), (int) ($dash['next_day']['id'] ?? 0)];
};
$expect = fn($name) => [idOf($plan, $name), idOf($plan, $name)];
check('A, B, C, D e ultimo allenamento su A: dopo A viene B (Focus e Home)', $proposed() === $expect('B'), json_encode($proposed()));
moveDay($e, idOf($plan, 'C'), 'up');
check('C su: A, C, B, D e il proposto diventa C', names($plan) === ['A', 'C', 'B', 'D'] && $proposed() === $expect('C'), json_encode(names($plan)) . ' ' . json_encode($proposed()));
moveDay($e, idOf($plan, 'C'), 'up');
check('C su: C, A, B, D e il proposto torna B', names($plan) === ['C', 'A', 'B', 'D'] && $proposed() === $expect('B'), json_encode(names($plan)) . ' ' . json_encode($proposed()));
moveDay($e, idOf($plan, 'D'), 'up');
check('D su: C, A, D, B e il proposto diventa D', names($plan) === ['C', 'A', 'D', 'B'] && $proposed() === $expect('D'), json_encode(names($plan)) . ' ' . json_encode($proposed()));
moveDay($e, idOf($plan, 'A'), 'down');
check('A giù: C, D, A, B e il proposto è B', names($plan) === ['C', 'D', 'A', 'B'] && $proposed() === $expect('B'), json_encode(names($plan)) . ' ' . json_encode($proposed()));
moveDay($e, idOf($plan, 'B'), 'up');
check('B su: C, D, B, A: A è l\'ultimo e si riparte dal primo, C', names($plan) === ['C', 'D', 'B', 'A'] && $proposed() === $expect('C'), json_encode(names($plan)) . ' ' . json_encode($proposed()));

echo "La scheda è bloccata mentre si riordina\n";
// Un'altra connessione tiene il blocco della scheda (e dei suoi giorni): la richiesta aspetta e, a blocco caduto, riordina
// i giorni che ci sono
$holder = (new Database())->getConnection();
$u = newUser('roLock', 'plus');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
holdPlanAndDays($holder, $plan);
$pending = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody($ids[2], 'up'), $u);
sleep(2);
check('con la scheda bloccata la richiesta aspetta: ordine ancora A, B, C', names($plan) === ['A', 'B', 'C'], json_encode(daysOf($plan)));
$errorCode = holderCommit($holder, function () {});
check('il blocco cade senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('poi la richiesta riesce: A, C, B', $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['B', 3]], "codice $code: " . json_encode(daysOf($plan)));

echo "Un'eliminazione di giorno non ancora confermata\n";
// La connessione di prova fa quello che fa WorkoutDay::delete() (blocca la scheda e i giorni, cancella, rinumera) e non
// conferma. Il riordino di un altro giorno aspetta e poi lavora sui giorni rimasti; quello del giorno eliminato trova 404
foreach (['un altro giorno' => ['D', 'up'], 'il giorno eliminato' => ['B', 'up']] as $desc => [$target, $direction]) {
    $u = newUser('roDel' . md5($desc), 'plus');
    $plan = newPlan($u['id'], ['A', 'B', 'C', 'D']);
    $ids = dayIds($plan);
    $holder->beginTransaction();
    $holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE")->execute([$plan]);
    $holder->prepare("SELECT plan_id FROM gym_workout_days WHERE id = ? FOR UPDATE")->execute([$ids[1]]);
    $holder->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE")->execute([$plan]);
    $holder->prepare("DELETE FROM gym_workout_days WHERE id = ?")->execute([$ids[1]]);
    foreach ([$ids[0] => 1, $ids[2] => 2, $ids[3] => 3] as $id => $order) {
        $holder->prepare("UPDATE gym_workout_days SET day_order = ? WHERE id = ?")->execute([$order, $id]);
    }
    $pending = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody(idOf($plan, $target), $direction), $u);
    sleep(2);
    check("$desc: con l'eliminazione non confermata la richiesta aspetta (dall'altra connessione i giorni sono ancora 4)", dayCount($plan) === 4 && names($plan) === ['A', 'B', 'C', 'D'], json_encode(daysOf($plan)));
    $errorCode = holderCommit($holder, function () {});
    check("$desc: l'eliminazione si conferma senza errore 1213", $errorCode === null, 'errore ' . json_encode($errorCode));
    [$code, $res] = waitPost($pending);
    if ($target === 'D') {
        check("$desc: D su fra A, C, D: A, D, C con ordini 1..3", $code === 200 && daysOf($plan) === [['A', 1], ['D', 2], ['C', 3]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode(daysOf($plan)));
    } else {
        check("$desc: 404 e i giorni rimasti restano A, C, D con ordini 1..3", $code === 404 && daysOf($plan) === [['A', 1], ['C', 2], ['D', 3]], "codice $code: " . json_encode(daysOf($plan)));
    }
}

echo "Un'aggiunta di giorno non ancora confermata\n";
// Come create_days.php: utente e scheda bloccati, COUNT/MAX letti senza blocco, il giorno inserito alla conferma. Il riordino
// aspetta la scheda, poi vede anche il giorno nuovo: nessun ordine doppio e il giorno nuovo resta l'ultimo
$u = newUser('roAdd', 'plus');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
$ids = dayIds($plan);
$holder->beginTransaction();
$holder->prepare("SELECT id FROM gym_users WHERE id = ? FOR UPDATE")->execute([$u['id']]);
$holder->prepare("SELECT id FROM gym_workout_plans WHERE id = ? AND user_id = ? FOR UPDATE")->execute([$plan, $u['id']]);
$holder->prepare("SELECT COUNT(*), COALESCE(MAX(day_order), 0) FROM gym_workout_days WHERE plan_id = ?")->execute([$plan]);
$pending = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody($ids[2], 'up'), $u);
sleep(2);
check('con la scheda bloccata da un\'aggiunta il riordino aspetta: ancora A, B, C', names($plan) === ['A', 'B', 'C'], json_encode(daysOf($plan)));
$errorCode = holderCommit($holder, function () use ($holder, $plan) {
    $holder->prepare("INSERT INTO gym_workout_days (plan_id, name, day_order) VALUES (?, 'Nuovo', 4)")->execute([$plan]);
});
check('l\'aggiunta si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code, $res] = waitPost($pending);
check('finita l\'aggiunta il riordino riesce: A, C, B, Nuovo con ordini 1..4 (il giorno nuovo è l\'ultimo, nessun ordine doppio)',
    $code === 200 && daysOf($plan) === [['A', 1], ['C', 2], ['B', 3], ['Nuovo', 4]] && responseDays($res) === daysOf($plan), "codice $code: " . json_encode(daysOf($plan)));
// L'aggiunta vera contro un riordino in corso (la connessione di prova tiene scheda e giorni)
$u = newUser('roAdd2', 'plus');
$plan = newPlan($u['id'], ['A', 'B', 'C']);
holdPlanAndDays($holder, $plan);
$pending = startPost(PORT_A, '/api/workout/create_days.php', ['plan_id' => $plan, 'days' => [['name' => 'Nuovo']]], $u);
sleep(2);
check('con un riordino in corso l\'aggiunta aspetta: ancora 3 giorni', dayCount($plan) === 3, 'giorni ' . dayCount($plan));
$errorCode = holderCommit($holder, function () use ($holder, $plan) {
    $ids = dayIds($plan);
    $holder->prepare("UPDATE gym_workout_days SET day_order = 1 WHERE id = ?")->execute([$ids[1]]);
    $holder->prepare("UPDATE gym_workout_days SET day_order = 2 WHERE id = ?")->execute([$ids[0]]);
});
check('il riordino si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code] = waitPost($pending);
check('poi l\'aggiunta riesce: B, A, C, Nuovo con ordini 1..4', $code === 201 && daysOf($plan) === [['B', 1], ['A', 2], ['C', 3], ['Nuovo', 4]], "codice $code: " . json_encode(daysOf($plan)));

echo "Eliminare un giorno mentre un riordino è in corso\n";
// La connessione di prova tiene scheda e giorni (un riordino non confermato): delete_day.php vero aspetta, poi rinumera i
// giorni rimasti vedendo l'ordine nuovo
$u = newUser('roDelAfter', 'plus');
$plan = newPlan($u['id'], ['A', 'B', 'C', 'D']);
$ids = dayIds($plan);
holdPlanAndDays($holder, $plan);
$holder->prepare("UPDATE gym_workout_days SET day_order = 3 WHERE id = ?")->execute([$ids[3]]);
$holder->prepare("UPDATE gym_workout_days SET day_order = 4 WHERE id = ?")->execute([$ids[2]]);
$pending = startPost(PORT_A, '/api/workout/delete_day.php', ['day_id' => $ids[0]], $u);
sleep(2);
check('l\'eliminazione aspetta il riordino: dall\'altra connessione ci sono ancora 4 giorni', dayCount($plan) === 4, 'giorni ' . dayCount($plan));
$errorCode = holderCommit($holder, function () {});
check('il riordino si conferma senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code] = waitPost($pending);
check('poi l\'eliminazione riesce: B, D, C con ordini 1..3', $code === 200 && daysOf($plan) === [['B', 1], ['D', 2], ['C', 3]], "codice $code: " . json_encode(daysOf($plan)));

echo "Due riordini insieme sulla stessa scheda\n";
// Con la scheda tenuta dalla connessione di prova partono due richieste: C su, due volte. Aspettano entrambe e poi si
// mettono in fila: la seconda parte dal risultato della prima (C, A, B, D), senza ordini doppi
$u = newUser('roTwice', 'plus');
$plan = newPlan($u['id'], ['A', 'B', 'C', 'D']);
$c = idOf($plan, 'C');
holdPlanAndDays($holder, $plan);
$first = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody($c, 'up'), $u);
$second = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody($c, 'up'), $u);
sleep(2);
check('con la scheda tenuta le due richieste aspettano: ancora A, B, C, D', names($plan) === ['A', 'B', 'C', 'D'], json_encode(daysOf($plan)));
$errorCode = holderCommit($holder, function () {});
check('il blocco cade senza errore 1213', $errorCode === null, 'errore ' . json_encode($errorCode));
[$code1] = waitPost($first);
[$code2] = waitPost($second);
check('le due richieste riescono e C è salito di due posti: C, A, B, D con ordini 1..4', $code1 === 200 && $code2 === 200 && daysOf($plan) === [['C', 1], ['A', 2], ['B', 3], ['D', 4]], "codici $code1 $code2: " . json_encode(daysOf($plan)));
// Senza nessun blocco tenuto: richieste vere contemporanee, e il risultato è comunque una fila di ordini 1..n
foreach (['stesso giorno' => [['C', 'up'], ['C', 'up']], 'giorni diversi' => [['B', 'up'], ['C', 'down']], 'tre insieme' => [['A', 'down'], ['D', 'up'], ['B', 'down']]] as $desc => $moves) {
    $u = newUser('roPar' . md5($desc), 'plus');
    $plan = newPlan($u['id'], ['A', 'B', 'C', 'D']);
    $res = parallelPost(PORT_A, '/api/workout/reorder_day.php', array_map(fn($m) => moveBody(idOf($plan, $m[0]), $m[1]), $moves), $u);
    $orders = array_column(daysOf($plan), 1);
    check("$desc, richieste vere contemporanee: tutte 200, ordini 1..4 senza doppi e gli stessi quattro giorni",
        count(array_filter($res, fn($x) => $x[0] === 200)) === count($moves) && $orders === [1, 2, 3, 4] && count(array_unique(names($plan))) === 4, json_encode($res) . ' ' . json_encode(daysOf($plan)));
}

echo "Un altro utente riordina la sua scheda (stallo)\n";
// La connessione di prova fa per la scheda dell'altro utente tutto quello che fa un riordino: blocca scheda e giorni, e resta
// aperta. Il riordino di questo utente non aspetta (altra scheda), finisce, e poi l'altra connessione conferma senza 1213
$a1 = newUser('roX1', 'plus');
$a2 = newUser('roX2', 'plus');
$planA1 = newPlan($a1['id'], ['A', 'B', 'C']);
$planA2 = newPlan($a2['id'], ['P', 'Q', 'R']);
$idsA2 = dayIds($planA2);
holdPlanAndDays($holder, $planA2);
$pending = startPost(PORT_A, '/api/workout/reorder_day.php', moveBody(idOf($planA1, 'C'), 'up'), $a1);
[$code, $res] = waitPost($pending);
check('il riordino dell\'altro utente, con la scheda altrui bloccata, finisce subito: 200 e A, C, B', $code === 200 && daysOf($planA1) === [['A', 1], ['C', 2], ['B', 3]], "codice $code: " . json_encode($res));
$errorCode = holderCommit($holder, function () use ($holder, $idsA2) {
    $holder->prepare("UPDATE gym_workout_days SET day_order = 1 WHERE id = ?")->execute([$idsA2[1]]);
    $holder->prepare("UPDATE gym_workout_days SET day_order = 2 WHERE id = ?")->execute([$idsA2[0]]);
});
check('l\'altra connessione conferma il suo riordino senza errore 1213 (nessuna attesa incrociata)', $errorCode === null, 'errore ' . json_encode($errorCode));
check('la scheda dell\'altro utente è Q, P, R', names($planA2) === ['Q', 'P', 'R'], json_encode(daysOf($planA2)));

finishTest();
