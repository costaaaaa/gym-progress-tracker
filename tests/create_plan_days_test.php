<?php
// Eseguito da tests/create_plan_days.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase (run).
//
// Avvia il server integrato di PHP sul backend e chiama workout/create_plan.php con il campo facoltativo
// `days`: scheda e giorni in una sola richiesta, tutto o niente.
$backend = $argv[1];
require $backend . '/config/database.php';

require __DIR__ . '/lib/http_test.php';

$conn = (new Database())->getConnection();

startTestServer($backend);

// Utente di prova con token Bearer, livello free (2 schede, 4 giorni per scheda)
function newUser($name)
{
    global $conn;
    $conn->prepare("INSERT INTO gym_users (username, email, password) VALUES (?, ?, ?)")
        ->execute([$name, "$name@example.test", password_hash('Prova!SchedaGiorni2026', PASSWORD_DEFAULT)]);
    $id = (int)$conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    $conn->prepare("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))")
        ->execute([$id, hash('sha256', $token)]);
    return [$id, $token];
}

function scalar($sql, $params = [])
{
    global $conn;
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchColumn();
}

function planCount($userId)
{
    return (int)scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE user_id = ?", [$userId]);
}

function dayCountOfUser($userId)
{
    return (int)scalar("SELECT COUNT(*) FROM gym_workout_days d JOIN gym_workout_plans p ON p.id = d.plan_id WHERE p.user_id = ?", [$userId]);
}

// Giorni di una scheda dal database: [[name, day_order], ...] in ordine di day_order
function daysOf($planId)
{
    global $conn;
    $stmt = $conn->prepare("SELECT name, day_order FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order");
    $stmt->execute([$planId]);
    return array_map(fn($r) => [$r['name'], (int)$r['day_order']], $stmt->fetchAll(PDO::FETCH_ASSOC));
}

function createPlan($token, array $extra)
{
    return call('POST', '/api/workout/create_plan.php', $token, ['name' => 'Scheda'] + $extra);
}

function dayNames(array $names)
{
    return array_map(fn($n) => ['name' => $n], $names);
}

echo "con days: scheda e giorni insieme\n";
[$uid, $token] = newUser('conGiorni');
[$code, $res] = createPlan($token, ['description' => 'd', 'days' => dayNames(['Giorno 1', 'Giorno 2', 'Giorno 3'])]);
$planId = (int)($res['plan']['id'] ?? 0);
$createdMessage = $res['message'] ?? null;
check('201 con message, plan e days', $code === 201 && isset($res['message']) && $planId > 0 && ($res['plan']['name'] ?? '') === 'Scheda'
    && ($res['plan']['description'] ?? '') === 'd' && is_array($res['days'] ?? null), "codice $code: " . json_encode($res));
check('la risposta ha i giorni con id, name e day_order da 1', count($res['days'] ?? []) === 3
    && array_keys($res['days'][0] ?? []) === ['id', 'name', 'day_order']
    && ($res['days'][1]['name'] ?? '') === 'Giorno 2' && array_map(fn($d) => (int)$d['day_order'], $res['days'] ?? []) === [1, 2, 3], json_encode($res['days'] ?? null));
check('nel database: una scheda con i 3 giorni nell\'ordine dato', planCount($uid) === 1
    && daysOf($planId) === [['Giorno 1', 1], ['Giorno 2', 2], ['Giorno 3', 3]], json_encode(daysOf($planId)));
check('gli id dei giorni in risposta sono quelli del database', $planId > 0 && count($res['days'] ?? []) === 3 && array_map(fn($d) => (int)$d['id'], $res['days'] ?? [])
    === array_map('intval', (function () use ($planId) {
        global $conn;
        $s = $conn->prepare("SELECT id FROM gym_workout_days WHERE plan_id = ? ORDER BY day_order");
        $s->execute([$planId]);
        return $s->fetchAll(PDO::FETCH_COLUMN);
    })()));

echo "senza days: come prima\n";
[$uid, $token] = newUser('senzaGiorni');
[$code, $res] = createPlan($token, ['description' => 'd']);
check('201 e nessun giorno creato', $code === 201 && planCount($uid) === 1 && dayCountOfUser($uid) === 0, "codice $code");
// Il corpo esatto di sempre, valori e tipi compresi: solo l'id cambia da una scheda all'altra
$sameId = $res['plan']['id'] ?? null;
check('la risposta è quella di sempre: message e plan (id, name, description, is_active), niente days',
    $res === ['message' => $createdMessage, 'plan' => ['id' => $sameId, 'name' => 'Scheda', 'description' => 'd', 'is_active' => '1']]
    && is_string($sameId) && (int)$sameId > 0, json_encode($res));

echo "tetti: niente creato\n";
[$uid, $token] = newUser('tettoGiorni');
[$code, $res] = createPlan($token, ['days' => dayNames(['A', 'B', 'C', 'D', 'E'])]);
check('giorni oltre il tetto del Gratis (5 su 4): 409 too_many_days, limit 4, testo del Gratis',
    $code === 409 && ($res['code'] ?? '') === 'too_many_days' && ($res['limit'] ?? 0) === 4
    && ($res['message'] ?? '') === 'Una scheda può avere al massimo 4 giorni. Con Plus o Pro il limite è più alto.', "codice $code: " . json_encode($res));
check('giorni oltre il tetto: nessuna scheda e nessun giorno creati', planCount($uid) === 0 && dayCountOfUser($uid) === 0);
[$code, $res] = createPlan($token, ['days' => dayNames(['A', 'B', 'C', 'D'])]);
check('esattamente al tetto (4 su 4): 201', $code === 201 && count($res['days'] ?? []) === 4, "codice $code: " . json_encode($res));

[$uid, $token] = newUser('tettoSchede');
createPlan($token, []);
createPlan($token, []);
[$code, $res] = createPlan($token, ['days' => dayNames(['A', 'B'])]);
check('schede oltre il tetto (la terza del Gratis): 409 too_many_plans', $code === 409 && ($res['code'] ?? '') === 'too_many_plans' && ($res['limit'] ?? 0) === 2, "codice $code: " . json_encode($res));
check('schede oltre il tetto: nessuna scheda e nessun giorno in più', planCount($uid) === 2 && dayCountOfUser($uid) === 0);

echo "errore a metà: niente resta\n";
[$uid, $token] = newUser('erroreMeta');
// Il secondo nome di 101 caratteri supera varchar(100): MySQL (modalità rigida) rifiuta la riga dopo che
// la scheda e il primo giorno sono già inseriti nella transazione
[$code, $res] = createPlan($token, ['days' => dayNames(['Giorno 1', str_repeat('x', 101), 'Giorno 3'])]);
check('giorno che fallisce a metà: 503 con il testo plan_create_failed', $code === 503
    && ($res['message'] ?? '') === 'Impossibile creare la scheda di allenamento. Riprova più tardi.', "codice $code: " . json_encode($res));
check('giorno che fallisce a metà: nessuna scheda e nessun giorno rimasti', planCount($uid) === 0 && dayCountOfUser($uid) === 0,
    'schede ' . planCount($uid) . ', giorni ' . dayCountOfUser($uid));
[$code, $res] = createPlan($token, ['days' => dayNames(['Giorno 1', 'Giorno 2'])]);
check('dopo il fallimento si riprova: 201 e una sola scheda', $code === 201 && planCount($uid) === 1 && dayCountOfUser($uid) === 2, "codice $code: " . json_encode($res));

echo "scheda attiva\n";
[$uid, $token] = newUser('attiva');
[, $first] = createPlan($token, ['days' => dayNames(['A'])]);
[, $second] = createPlan($token, ['days' => dayNames(['A', 'B'])]);
check('la prima scheda nasce attiva, la seconda no', (int)($first['plan']['is_active'] ?? -1) === 1 && (int)($second['plan']['is_active'] ?? -1) === 0, json_encode([$first['plan'] ?? null, $second['plan'] ?? null]));
check('nel database resta attiva solo la prima', (int)scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE user_id = ? AND is_active = 1", [$uid]) === 1
    && (int)scalar("SELECT id FROM gym_workout_plans WHERE user_id = ? AND is_active = 1", [$uid]) === (int)($first['plan']['id'] ?? 0));
// Gratis: due schede al massimo; la richiesta esplicita di is_active si prova con Plus (tre schede)
[$uid, $token] = newUser('attivaPlus');
$conn->prepare("UPDATE gym_users SET tier = 'plus' WHERE id = ?")->execute([$uid]);
[, $p1] = createPlan($token, ['days' => dayNames(['A'])]);
[$code, $p2] = call('POST', '/api/workout/create_plan.php', $token, ['name' => 'Seconda', 'is_active' => true, 'days' => dayNames(['A', 'B'])]);
check('con is_active e days: la nuova diventa l\'unica attiva e ha i suoi giorni', $code === 201 && (int)($p2['plan']['is_active'] ?? -1) === 1
    && (int)scalar("SELECT COUNT(*) FROM gym_workout_plans WHERE user_id = ? AND is_active = 1", [$uid]) === 1
    && (int)scalar("SELECT is_active FROM gym_workout_plans WHERE id = ?", [(int)($p1['plan']['id'] ?? 0)]) === 0
    && count(daysOf((int)($p2['plan']['id'] ?? 0))) === 2, "codice $code: " . json_encode($p2));

echo "days malformato: 400 e niente creato\n";
[$uid, $token] = newUser('malformato');
$incomplete = 'Impossibile creare i giorni di allenamento. Dati incompleti.';
$bad = [
    'days non array (stringa)' => 'Giorno 1',
    'days non array (numero)' => 5,
    'days oggetto' => new stdClass(),
    'days null' => null,
    'days vuoto' => [],
    'elemento senza name' => [['name' => 'A'], ['titolo' => 'B']],
    'elemento che non è un oggetto' => [['name' => 'A'], 'B'],
    'name non stringa' => [['name' => 'A'], ['name' => 7]],
    'name array' => [['name' => ['x']]],
    'name vuoto' => [['name' => '']],
    'name di soli spazi' => [['name' => '   ']],
];
foreach ($bad as $desc => $days) {
    [$code, $res] = createPlan($token, ['days' => $days]);
    check("$desc: 400 days_create_incomplete", $code === 400 && ($res['message'] ?? '') === $incomplete, "codice $code: " . json_encode($res));
}
check('days malformato: nessuna scheda e nessun giorno creati', planCount($uid) === 0 && dayCountOfUser($uid) === 0);
[$code, $res] = call('POST', '/api/workout/create_plan.php', $token, ['days' => dayNames(['A'])]);
check('senza nome della scheda resta il 400 di sempre (plan_create_incomplete)', $code === 400
    && ($res['message'] ?? '') === 'Impossibile creare la scheda di allenamento. Dati incompleti.' && planCount($uid) === 0, "codice $code: " . json_encode($res));

finishTest();
