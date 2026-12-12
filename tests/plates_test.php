<?php
// Eseguito da tests/plates.sh (serve un database con lo schema del repo).
// Argomenti: cartella backend da provare, fase.
//
// I dati dei dischi, lato server: focus_tools.plates, plate_setup ed exercise_bars in user/read.php e
// user/update_settings.php, le scelte del bilanciere salvate da workout/record_workout.php e user/export.php.
$backend = $argv[1];
require $backend . '/config/database.php';
require __DIR__ . '/lib/http_test.php';
require __DIR__ . '/lib/server_test.php';

const PORT_A = 8112;
const MSG_INVALID = 'Configurazione dei dischi non supportata.';

foreach (['RL_WORKOUT_SAVE_USER_MAX', 'RL_REGISTER_MAX'] as $v) {
    putenv("$v=1000");
}
putenv('MAIL_DRIVER=log');

startServer($backend, PORT_A, '/tmp/pl-a.log', []);

$conn = (new Database())->getConnection();

function scalar($query, $params = [])
{
    global $conn;
    return dbScalar($conn, $query, $params);
}
function api($method, $path, $auth = null, $body = null, $extra = [])
{
    return httpApi(PORT_A, $method, $path, $auth, $body, $extra);
}
function sql($query, $params = [])
{
    global $conn;
    dbSql($conn, $query, $params);
}
// Account di prova (livello Pro: salvare senza giorno di scheda non dà 403). Ritorna ['id' =>, 'bearer' =>]
function newUser($name)
{
    global $conn;
    sql("INSERT INTO gym_users (username, email, password, tier) VALUES (?, ?, ?, 'pro')",
        [$name, "$name@example.test", password_hash('Prova!Dischi2026', PASSWORD_DEFAULT)]);
    $id = (int) $conn->lastInsertId();
    $token = bin2hex(random_bytes(16));
    sql("INSERT INTO gym_api_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))", [$id, hash('sha256', $token)]);
    return ['id' => $id, 'bearer' => $token];
}
function exerciseId($n)
{
    return (int) scalar("SELECT id FROM gym_exercises ORDER BY id LIMIT 1 OFFSET " . (int) $n);
}
function exerciseName($id)
{
    return scalar("SELECT name FROM gym_exercises WHERE id = ?", [$id]);
}
function profile($user)
{
    return api('GET', '/api/user/read.php', $user);
}
function settings($user, $body)
{
    return api('POST', '/api/user/update_settings.php', $user, $body);
}
// plate_setup e exercise_bars come stanno nel database, decodificati (null se NULL)
function storedSetup($id)
{
    $json = scalar("SELECT plate_setup FROM gym_users WHERE id = ?", [$id]);
    return $json === null ? null : json_decode($json, true);
}
function storedBars($id)
{
    $json = scalar("SELECT exercise_bars FROM gym_users WHERE id = ?", [$id]);
    return $json === null ? null : json_decode($json, true);
}
function setBars($id, array $bars)
{
    sql("UPDATE gym_users SET exercise_bars = ? WHERE id = ?", [json_encode((object) $bars), $id]);
}
// Un trigger che fa fallire ogni UPDATE di gym_users che cambia plate_setup o exercise_bars (da togliere con DROP TRIGGER zz_users_fail)
function failOnPlateUpdate()
{
    sql("CREATE TRIGGER zz_users_fail BEFORE UPDATE ON gym_users FOR EACH ROW BEGIN "
        . "IF NOT (NEW.exercise_bars <=> OLD.exercise_bars) OR NOT (NEW.plate_setup <=> OLD.plate_setup) THEN "
        . "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'prova'; END IF; END");
}
function tools($technique, $weight, $plates)
{
    return ['technique' => $technique, 'suggested_weight' => $weight, 'plates' => $plates];
}
function record($user, array $records, array $extra = [])
{
    return api('POST', '/api/workout/record_workout.php', $user, ['workout_records' => $records] + $extra);
}
function set($exerciseId, $setNumber = 1)
{
    return ['exercise_id' => $exerciseId, 'set_number' => $setNumber, 'weight' => 50, 'reps' => '8'];
}
// Le chiavi della risposta di un salvataggio e il numero di serie salvate: devono essere quelle di sempre
function saveShape($r)
{
    return [$r[0], $r[1]['success'] ?? null, $r[1]['sets_saved'] ?? null, array_keys($r[1] ?? [])];
}

// Un setup valido con un bilanciere personalizzato (c1) e uno nell'altra unità (c2)
$setup = [
    'kg' => ['plates' => [25, 20, 15, 10, 5, 2.5, 1.25], 'bars' => ['ez' => 12, 'c1' => 8]],
    'lb' => ['plates' => [45, 35, 25, 10, 5, 2.5], 'bars' => ['c2' => 30]],
    'custom' => [['id' => 'c1', 'name' => 'Bilanciere di casa'], ['id' => 'c2', 'name' => 'Barra lunga']],
];
// Come lo restituisce il server: bars in ordine alfabetico
$setupBack = ['kg' => ['plates' => [25, 20, 15, 10, 5, 2.5, 1.25], 'bars' => ['c1' => 8, 'ez' => 12]]] + $setup;

echo "Registrazione e lettura\n";
$u = newUser('pla');
$r = profile($u);
check('read.php: focus_tools con tre chiavi, tutte accese', $r[0] === 200 && ($r[1]['focus_tools'] ?? null) === tools(true, true, true), $r[2]);
check('read.php: plate_setup null per un account nuovo', $r[0] === 200 && array_key_exists('plate_setup', $r[1]) && $r[1]['plate_setup'] === null, $r[2]);
check('read.php: exercise_bars esce come oggetto vuoto {} e non come []', strpos($r[2], '"exercise_bars":{}') !== false, $r[2]);
$r = api('POST', '/api/user/login.php', null, ['username' => 'pla', 'password' => 'Prova!Dischi2026']);
check('il login non cambia: niente plate_setup né exercise_bars', $r[0] === 200 && !array_key_exists('plate_setup', $r[1]['user'] ?? []) && !array_key_exists('exercise_bars', $r[1]['user'] ?? []), $r[2]);

echo "Strumento «Dischi»\n";
$r = settings($u, ['focus_tools' => ['plates' => false]]);
check('focus_tools.plates false: 200, risposta e database', $r[0] === 200 && ($r[1]['focus_tools'] ?? null) === tools(true, true, false)
    && scalar("SELECT focus_tool_plates FROM gym_users WHERE id = ?", [$u['id']]) == 0, $r[2]);
check('read.php la rilegge', (profile($u)[1]['focus_tools'] ?? null) === tools(true, true, false));
$r = settings($u, ['focus_tools' => ['technique' => false, 'plates' => true]]);
check('insieme a un\'altra chiave: 200', $r[0] === 200 && ($r[1]['focus_tools'] ?? null) === tools(false, true, true), $r[2]);
$r = settings($u, ['focus_tools' => ['technique' => true]]);
check('un\'altra chiave non tocca «Dischi»', $r[0] === 200 && ($r[1]['focus_tools'] ?? null) === tools(true, true, true), $r[2]);
foreach (['0' => 0, '"true"' => 'true', 'null' => null] as $label => $value) {
    $r = settings($u, ['focus_tools' => ['plates' => $value]]);
    check("plates = $label: 400, nessuna modifica", $r[0] === 400 && scalar("SELECT focus_tool_plates FROM gym_users WHERE id = ?", [$u['id']]) == 1, $r[2]);
}

echo "Preferenze dei dischi: scrittura\n";
$r = settings($u, ['plate_setup' => $setup]);
check('plate_setup valido: 200 e la risposta lo riporta', $r[0] === 200 && ($r[1]['plate_setup'] ?? null) === $setupBack, $r[2]);
check('la risposta riporta anche exercise_bars, oggetto vuoto', strpos($r[2], '"exercise_bars":{}') !== false, $r[2]);
check('nel database c\'è la versione pulita', storedSetup($u['id']) == $setupBack, json_encode(storedSetup($u['id'])));
check('read.php riporta lo stesso plate_setup', (profile($u)[1]['plate_setup'] ?? null) === $setupBack);
$other = ['lb' => ['plates' => [55, 45]]];
$r = settings($u, ['plate_setup' => $other]);
check('si sostituisce intero: il nuovo cancella il vecchio', $r[0] === 200 && ($r[1]['plate_setup'] ?? null) === $other && storedSetup($u['id']) == $other, $r[2]);
$r = settings($u, ['plate_setup' => ['kg' => ['plates' => [0.5, 25, 5, 20.0]]]]);
check('dischi in ordine sparso: salvati in ordine decrescente', $r[0] === 200 && ($r[1]['plate_setup'] ?? null) === ['kg' => ['plates' => [25, 20, 5, 0.5]]], $r[2]);
$r = settings($u, ['plate_setup' => null]);
check('null: torna ai predefiniti (NULL nel database)', $r[0] === 200 && array_key_exists('plate_setup', $r[1]) && $r[1]['plate_setup'] === null
    && scalar("SELECT plate_setup IS NULL FROM gym_users WHERE id = ?", [$u['id']]) == 1, $r[2]);
settings($u, ['plate_setup' => $other]);
$r = settings($u, ['plate_setup' => new stdClass()]);
check('oggetto vuoto: nessuna differenza, si salva NULL', $r[0] === 200 && $r[1]['plate_setup'] === null && scalar("SELECT plate_setup IS NULL FROM gym_users WHERE id = ?", [$u['id']]) == 1, $r[2]);
settings($u, ['plate_setup' => $other]);
$r = settings($u, ['plate_setup' => ['kg' => ['bars' => new stdClass()], 'lb' => new stdClass(), 'custom' => []]]);
check('parti vuote: nessuna differenza, si salva NULL', $r[0] === 200 && $r[1]['plate_setup'] === null && scalar("SELECT plate_setup IS NULL FROM gym_users WHERE id = ?", [$u['id']]) == 1, $r[2]);
$r = settings($u, ['plate_setup' => $other, 'gender' => 'F']);
check('insieme a un\'altra impostazione: tutte e due salvate', $r[0] === 200 && ($r[1]['gender'] ?? null) === 'F' && storedSetup($u['id']) == $other, $r[2]);
$r = settings($u, ['gender' => 'M']);
check('un\'altra impostazione non tocca plate_setup e la risposta lo riporta', $r[0] === 200 && storedSetup($u['id']) == $other && ($r[1]['plate_setup'] ?? null) === $other, $r[2]);

echo "Preferenze dei dischi: valori non validi\n";
$bads = [
    'disco non ammesso' => ['kg' => ['plates' => [20, 7]]],
    'disco lb in kg' => ['kg' => ['plates' => [45]]],
    'plates vuoto' => ['kg' => ['plates' => []]],
    'doppione' => ['kg' => ['plates' => [20, 20]]],
    'chiave sconosciuta' => ['st' => ['plates' => [5]]],
    'bilanciere none' => ['kg' => ['bars' => ['none' => 5]]],
    'peso sopra il massimo (kg)' => ['kg' => ['bars' => ['ez' => 51]]],
    'peso sopra il massimo (lb)' => ['lb' => ['bars' => ['ez' => 111]]],
    'peso non a passi di 0,25' => ['kg' => ['bars' => ['ez' => 12.3]]],
    'bilanciere personalizzato senza peso' => ['custom' => [['id' => 'c1', 'name' => 'A']]],
    'nome troppo lungo' => ['custom' => [['id' => 'c1', 'name' => str_repeat('a', 31)]], 'kg' => ['bars' => ['c1' => 5]]],
    'cinque personalizzati' => ['custom' => array_map(fn($i) => ['id' => "c$i", 'name' => "B$i"], [1, 2, 3, 4, 5]),
        'kg' => ['bars' => ['c1' => 5, 'c2' => 5, 'c3' => 5, 'c4' => 5, 'c5' => 5]]],
    'un elenco al posto dell\'oggetto' => [['kg' => ['plates' => [20]]]],
    'una stringa' => 'tutti',
    'un numero' => 5,
    'true' => true,
    'un elenco con un elenco vuoto' => [[]],
];
foreach ($bads as $label => $value) {
    $r = settings($u, ['plate_setup' => $value]);
    check("$label: 400 con il messaggio, nessuna modifica", $r[0] === 400 && ($r[1]['success'] ?? null) === false && ($r[1]['message'] ?? null) === MSG_INVALID
        && storedSetup($u['id']) == $other, $r[2]);
}
$r = settings($u, ['plate_setup' => ['kg' => ['plates' => [7]]], 'gender' => 'F']);
check('plate_setup non valido accanto a un campo valido: 400 e anche l\'altro non si salva', $r[0] === 400 && scalar("SELECT gender FROM gym_users WHERE id = ?", [$u['id']]) === 'M', $r[2]);
settings($u, ['locale' => 'en']);
$r = settings($u, ['plate_setup' => ['kg' => ['plates' => [7]]]]);
check('il messaggio in inglese', $r[0] === 400 && ($r[1]['message'] ?? null) === 'Plate setup not supported.', $r[2]);
settings($u, ['locale' => 'it']);

echo "exercise_bars non si scrive dalle preferenze\n";
$e0 = exerciseId(0);
$r = settings($u, ['exercise_bars' => [(string) $e0 => 'ez']]);
check('exercise_bars da solo: 400 (nessun campo), nessuna modifica', $r[0] === 400 && storedBars($u['id']) === null, $r[2]);
$r = settings($u, ['exercise_bars' => [(string) $e0 => 'ez'], 'gender' => 'F']);
check('exercise_bars accanto a un campo valido: si salva l\'altro, exercise_bars resta com\'era', $r[0] === 200 && storedBars($u['id']) === null, $r[2]);
settings($u, ['gender' => 'M']);

echo "Pulizia di exercise_bars quando cambia plate_setup\n";
$e1 = exerciseId(1);
$e2 = exerciseId(2);
$e3 = exerciseId(3);
settings($u, ['plate_setup' => $setup]);
setBars($u['id'], [$e0 => 'c1', $e1 => 'ez', $e2 => 'c2', $e3 => 'none']);
$r = settings($u, ['plate_setup' => ['kg' => ['bars' => ['c2' => 8]], 'custom' => [['id' => 'c2', 'name' => 'Solo questo']]]]);
check('un bilanciere personalizzato tolto: la sua voce sparisce, le altre restano', $r[0] === 200 && storedBars($u['id']) == [$e1 => 'ez', $e2 => 'c2', $e3 => 'none'], json_encode(storedBars($u['id'])));
check('la risposta riporta exercise_bars ripulito', ($r[1]['exercise_bars'] ?? null) == [(string) $e1 => 'ez', (string) $e2 => 'c2', (string) $e3 => 'none'], $r[2]);
check('read.php riporta lo stesso exercise_bars', (profile($u)[1]['exercise_bars'] ?? null) == [(string) $e1 => 'ez', (string) $e2 => 'c2', (string) $e3 => 'none']);
$r = settings($u, ['plate_setup' => null]);
check('ritorno ai predefiniti: restano solo le voci del catalogo', $r[0] === 200 && storedBars($u['id']) == [$e1 => 'ez', $e3 => 'none'], json_encode(storedBars($u['id'])));
setBars($u['id'], [$e0 => 'c1']);
settings($u, ['plate_setup' => null]);
check('tutte le voci tolte: oggetto vuoto in lettura', strpos(profile($u)[2], '"exercise_bars":{}') !== false, profile($u)[2]);
setBars($u['id'], [$e1 => 'ez']);
settings($u, ['gender' => 'F']);
check('un\'altra impostazione non tocca exercise_bars', storedBars($u['id']) == [$e1 => 'ez']);
settings($u, ['plate_setup' => ['kg' => ['plates' => [20]]]]);
check('un plate_setup senza bilancieri personalizzati lascia le voci del catalogo', storedBars($u['id']) == [$e1 => 'ez']);

echo "Scelte dei bilancieri salvate con l'allenamento\n";
$s = newUser('plsave');
settings($s, ['plate_setup' => ['kg' => ['bars' => ['c1' => 8]], 'custom' => [['id' => 'c1', 'name' => 'Casa']]]]);
setBars($s['id'], [$e3 => 'trap']);
$plain = record($s, [set($e0), set($e1)]);
check('(riferimento) salvataggio senza exercise_bars: 201', $plain[0] === 201, $plain[2]);
check('senza exercise_bars nel payload la mappa non cambia', storedBars($s['id']) == [$e3 => 'trap']);
$plain1 = record($s, [set($e0)]);
$r = record($s, [set($e0), set($e1)], ['exercise_bars' => [(string) $e0 => 'ez', (string) $e1 => 'c1']]);
check('voci valide: 201 e stessa forma di risposta di sempre', saveShape($r) === saveShape($plain), $r[2]);
check('le due voci si aggiungono, quella di un altro esercizio resta', storedBars($s['id']) == [$e3 => 'trap', $e0 => 'ez', $e1 => 'c1'], json_encode(storedBars($s['id'])));
$r = record($s, [set($e0)], ['exercise_bars' => [(string) $e0 => 'smith']]);
check('una voce nuova sostituisce la vecchia, le altre restano', $r[0] === 201 && storedBars($s['id']) == [$e3 => 'trap', $e0 => 'smith', $e1 => 'c1'], json_encode(storedBars($s['id'])));
$before = storedBars($s['id']);
$r = record($s, [set($e0)], ['exercise_bars' => [(string) $e2 => 'ez']]);
check('esercizio non tra quelli salvati: ignorato, 201 come sempre', saveShape($r) === saveShape($plain1) && storedBars($s['id']) == $before, $r[2]);
$r = record($s, [set($e0)], ['exercise_bars' => [(string) $e0 => 'barra']]);
check('bilanciere inesistente: ignorato, 201', saveShape($r) === saveShape($plain1) && storedBars($s['id']) == $before, $r[2]);
$r = record($s, [set($e0)], ['exercise_bars' => [(string) $e0 => 'c2']]);
check('personalizzato che l\'utente non ha: ignorato, 201', saveShape($r) === saveShape($plain1) && storedBars($s['id']) == $before, $r[2]);
$r = record($s, [set($e0), set($e1)], ['exercise_bars' => [(string) $e0 => 'ez', (string) $e1 => 'zzz', '999999' => 'ez']]);
check('una voce buona e due cattive: si applica solo la buona', $r[0] === 201 && storedBars($s['id']) == [$e3 => 'trap', $e0 => 'ez', $e1 => 'c1'], json_encode(storedBars($s['id'])));
$before = storedBars($s['id']);
foreach (['una stringa' => 'ez', 'un numero' => 5, 'un elenco' => ['ez'], 'null' => null, 'true' => true, 'valore non stringa' => [(string) $e0 => 5], 'valore lista' => [(string) $e0 => ['ez']]] as $label => $value) {
    $r = record($s, [set($e0)], ['exercise_bars' => $value]);
    check("exercise_bars come $label: ignorato, 201 come sempre", saveShape($r) === saveShape($plain1) && storedBars($s['id']) == $before, $r[2]);
}
$key = 'plates-key-0001';
$r = record($s, [set($e0)], ['idempotency_key' => $key, 'exercise_bars' => [(string) $e0 => 'olympic']]);
check('con idempotency_key: 201 e la scelta si applica', $r[0] === 201 && storedBars($s['id'])[$e0] === 'olympic', $r[2]);
$r = record($s, [set($e0)], ['idempotency_key' => $key, 'exercise_bars' => [(string) $e0 => 'ez']]);
check('reinvio con la stessa chiave: già salvato, la mappa non cambia', $r[0] === 200 && ($r[1]['already_saved'] ?? null) === true && storedBars($s['id'])[$e0] === 'olympic', $r[2]);
$n = newUser('plnomap');
$r = record($n, [set($e0)], ['exercise_bars' => [(string) $e0 => 'ez']]);
check('prima scelta di un account senza mappa: si crea', $r[0] === 201 && storedBars($n['id']) == [$e0 => 'ez'], $r[2]);
$r = record($n, [set($e0)], ['exercise_bars' => [(string) $e0 => 'c1']]);
check('senza plate_setup un personalizzato non esiste', $r[0] === 201 && storedBars($n['id']) == [$e0 => 'ez'], $r[2]);
$x = newUser('plbad');
$r = record($x, [['exercise_id' => $e0, 'set_number' => 1, 'weight' => 50, 'reps' => '0']], ['exercise_bars' => [(string) $e0 => 'ez']]);
check('un salvataggio rifiutato (400) non scrive la mappa', $r[0] === 400 && storedBars($x['id']) === null, $r[2]);
// Un errore dopo l'aggiornamento di exercise_bars (qui un trigger sulla tabella delle ricompense, scritta dopo la mappa
// da apply_workout_gamification) deve annullare anche la mappa: l'aggiornamento sta nella transazione del salvataggio
$t = newUser('plroll');
setBars($t['id'], [$e3 => 'trap']);
sql("CREATE TRIGGER zz_rewards_fail BEFORE INSERT ON gym_workout_rewards FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'prova'");
$r = record($t, [set($e0)], ['exercise_bars' => [(string) $e0 => 'ez']]);
sql("DROP TRIGGER zz_rewards_fail");
check('errore dopo l\'aggiornamento della mappa: risposta 500 di errore', $r[0] === 500 && ($r[1]['success'] ?? null) === false, $r[2]);
check('errore dopo l\'aggiornamento della mappa: nessun allenamento né serie salvati',
    (int) scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ?", [$t['id']]) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_sets s JOIN gym_workout_history h ON h.id = s.workout_history_id WHERE h.user_id = ?", [$t['id']]) === 0);
check('errore dopo l\'aggiornamento della mappa: exercise_bars com\'era', storedBars($t['id']) == [$e3 => 'trap'], json_encode(storedBars($t['id'])));
$r = record($t, [set($e0)], ['exercise_bars' => [(string) $e0 => 'ez']]);
check('tolto il trigger lo stesso salvataggio riesce e la scelta si applica', $r[0] === 201 && storedBars($t['id']) == [$e3 => 'trap', $e0 => 'ez'], $r[2]);
// L'altro verso: se è l'aggiornamento di exercise_bars a fallire, il salvataggio non scrive nulla. Con l'aggiornamento
// dopo il commit() l'allenamento sarebbe già salvato
$f = newUser('plfail');
setBars($f['id'], [$e3 => 'trap']);
failOnPlateUpdate();
$r = record($f, [set($e0)], ['exercise_bars' => [(string) $e0 => 'ez']]);
sql("DROP TRIGGER zz_users_fail");
check('fallisce l\'aggiornamento della mappa: risposta 500 di errore', $r[0] === 500 && ($r[1]['success'] ?? null) === false, $r[2]);
check('fallisce l\'aggiornamento della mappa: nessun allenamento né serie salvati',
    (int) scalar("SELECT COUNT(*) FROM gym_workout_history WHERE user_id = ?", [$f['id']]) === 0
    && (int) scalar("SELECT COUNT(*) FROM gym_workout_sets s JOIN gym_workout_history h ON h.id = s.workout_history_id WHERE h.user_id = ?", [$f['id']]) === 0);
check('fallisce l\'aggiornamento della mappa: exercise_bars com\'era', storedBars($f['id']) == [$e3 => 'trap'], json_encode(storedBars($f['id'])));

echo "Modello: un errore del database in updateProfile annulla la transazione di plate_setup\n";
require $backend . '/models/User.php';
$m = newUser('plmodel');
sql("UPDATE gym_users SET plate_setup = ? WHERE id = ?", [json_encode(['kg' => ['plates' => [25, 20]]]), $m['id']]);
$model = new User($conn);
$model->id = $m['id'];
failOnPlateUpdate();
try {
    $result = $model->updateProfile(['plate_setup' => null]);
} catch (Throwable $e) {
    $result = 'eccezione';
}
// Prima di togliere il trigger: DROP TRIGGER chiude (commit implicito) un'eventuale transazione rimasta aperta
$open = $conn->inTransaction();
if ($open) $conn->rollBack();
sql("DROP TRIGGER zz_users_fail");
check('restituisce false, senza eccezione', $result === false, var_export($result, true));
check('la transazione non resta aperta', $open === false);
check('plate_setup com\'era', storedSetup($m['id']) === ['kg' => ['plates' => [25, 20]]], json_encode(storedSetup($m['id'])));

echo "Due utenti\n";
check('le scelte di un utente non sono arrivate all\'altro', storedBars($u['id']) == [$e1 => 'ez'] && storedBars($x['id']) === null);
check('read.php del secondo utente: le sue scelte', (profile($n)[1]['exercise_bars'] ?? null) == [(string) $e0 => 'ez']);

echo "Esportazione\n";
$r = api('GET', '/api/user/export.php', $s);
$profile = $r[1]['profile'] ?? [];
check('export: plate_setup come oggetto, non come testo', $r[0] === 200 && ($profile['plate_setup'] ?? 'assente') === ['kg' => ['bars' => ['c1' => 8]], 'custom' => [['id' => 'c1', 'name' => 'Casa']]], $r[2]);
check('export: exercise_bars come elenco con il nome dell\'esercizio',
    ($profile['exercise_bars'] ?? null) === [
        ['exercise' => exerciseName($e0), 'bar' => 'olympic'], ['exercise' => exerciseName($e1), 'bar' => 'c1'], ['exercise' => exerciseName($e3), 'bar' => 'trap'],
    ], json_encode($profile['exercise_bars'] ?? null));
check('export: focus_tool_plates presente', (string) ($profile['focus_tool_plates'] ?? '') === '1', $r[2]);
sql("UPDATE gym_users SET focus_tool_plates = 0 WHERE id = ?", [$s['id']]);
check('export: focus_tool_plates segue il valore salvato', (string) (api('GET', '/api/user/export.php', $s)[1]['profile']['focus_tool_plates'] ?? '') === '0');
setBars($s['id'], [$e0 => 'olympic', 99999999 => 'ez']);
check('export: una voce di un esercizio che non esiste più si salta', (api('GET', '/api/user/export.php', $s)[1]['profile']['exercise_bars'] ?? null) === [['exercise' => exerciseName($e0), 'bar' => 'olympic']]);
$r = api('GET', '/api/user/export.php', newUser('plexport'));
check('export di un account nuovo: plate_setup null, exercise_bars elenco vuoto', valueOf($r[1]['profile'] ?? [], 'plate_setup') === null && ($r[1]['profile']['exercise_bars'] ?? null) === [], $r[2]);

function valueOf($array, $key)
{
    return is_array($array) && array_key_exists($key, $array) ? $array[$key] : 'assente';
}

finishTest();
