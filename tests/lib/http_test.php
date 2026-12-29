<?php
// Aiuti comuni dei test PHP con database e server (da includere con require, non da eseguire): check(),
// startTestServer(), call(), authHeader() (l'header Authorization di un utente di prova), startPost() e
// waitPost() (una POST in un processo a sé, il chiamante intanto fa altro), parallelPost() (più POST allo
// stesso istante), yearweek(), isEarlyWeek() e settleClock() (settimana e mezzanotte di un fuso) e finishTest(). Usato dai test PHP lanciati dai rispettivi .sh con
// MySQL usa e getta (tests/lib/throwaway_mysql.sh). Alla fine il test stampa
// «CONTROLLI <n> FALLITI <m>» (finishTest()) e esce con 1 se un controllo è fallito.

$fails = 0;
$checks = 0;
function check($desc, $cond, $detail = '')
{
    global $fails, $checks;
    $checks++;
    if ($cond) {
        echo "  \033[32m✓\033[0m $desc\n";
    } else {
        $fails++;
        echo "  \033[31m✗\033[0m $desc\n";
        if ($detail !== '') {
            echo "      $detail\n";
        }
    }
}

// Server integrato di PHP sul backend, nello stesso container: figlio di questo processo, ne eredita
// l'ambiente (DB_*). Si ferma a fine script.
$port = 8099;
function startTestServer($backend)
{
    global $port;
    $server = proc_open(['php', '-S', "127.0.0.1:$port", '-t', $backend], [0 => ['file', '/dev/null', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['file', '/tmp/server.log', 'w']], $pipes);
    register_shutdown_function(function () use ($server) {
        proc_terminate($server);
    });
    for ($i = 0; $i < 50; $i++) {
        $sock = @fsockopen('127.0.0.1', $port);
        if ($sock) { fclose($sock); break; }
        usleep(100000);
    }
}

// Chiamata HTTP ($extraHeaders: array di righe di header, es. ['X-Locale: en']): ritorna [codice, JSON decodificato come array, corpo grezzo]
function call($method, $path, $token, $body = null, $extraHeaders = [])
{
    global $port;
    $headers = "Authorization: Bearer $token\r\nContent-Type: application/json\r\n" . implode('', array_map(fn($h) => "$h\r\n", $extraHeaders));
    $context = stream_context_create(['http' => [
        'method' => $method, 'header' => $headers, 'ignore_errors' => true, 'timeout' => 30,
        'content' => $body === null ? '' : json_encode($body),
    ]]);
    $raw = file_get_contents("http://127.0.0.1:$port$path", false, $context);
    $code = 0;
    $responseHeaders = function_exists('http_get_last_response_headers') ? http_get_last_response_headers() : ($http_response_header ?? []);
    if (isset($responseHeaders[0]) && preg_match('/ (\d{3})/', $responseHeaders[0], $m)) {
        $code = (int)$m[1];
    }
    return [$code, json_decode((string)$raw, true), (string)$raw];
}

// Header Authorization di un utente di prova (array con la chiave 'bearer', stringa anche vuota); null = nessun header
function authHeader(?array $auth)
{
    if ($auth === null) {
        return '';
    }
    if (!isset($auth['bearer']) || !is_string($auth['bearer'])) {
        throw new InvalidArgumentException("auth: serve un array con la chiave 'bearer' (stringa), o null per nessun token");
    }
    return "Authorization: Bearer {$auth['bearer']}\r\n";
}
// Una richiesta POST in un processo PHP a sé (così il chiamante può fare altro mentre aspetta), che parte all'istante
// $startAt (microtime; 0 = subito). $auth: l'array di un utente di prova con la chiave 'bearer' (header Authorization), o null
// per una richiesta senza token (registrazione); ogni altra forma, anche 'bearer' => null, è un errore. Ritorna l'handle per
// waitPost().
function startPost($port, $path, array $body, ?array $auth, $startAt = 0.0, $timeout = 30)
{
    $script = '/tmp/http-test-post.php';
    file_put_contents($script, '<?php $t = (float)$argv[1]; while (microtime(true) < $t) usleep(200);
        $c = stream_context_create(["http" => ["method" => "POST", "header" => "Content-Type: application/json\r\n" . $argv[5], "content" => $argv[3], "ignore_errors" => true, "timeout" => (int)$argv[6]]]);
        $r = file_get_contents("http://127.0.0.1:" . $argv[2] . $argv[4], false, $c);
        $h = function_exists("http_get_last_response_headers") ? http_get_last_response_headers() : ($http_response_header ?? []);
        preg_match("/ (\d{3})/", $h[0] ?? "", $m); echo ($m[1] ?? 0), " ", $r;');
    $pipes = [];
    $proc = proc_open(['php', $script, (string) $startAt, (string) $port, json_encode($body), $path, authHeader($auth), (string) $timeout],
        [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
    return [$proc, $pipes];
}
// Aspetta la risposta di startPost(): [codice HTTP, JSON decodificato, corpo grezzo]
function waitPost($handle)
{
    $raw = stream_get_contents($handle[1][1]);
    proc_close($handle[0]);
    return [(int) substr($raw, 0, 3), json_decode(substr($raw, 4), true), substr($raw, 4)];
}
// Richieste POST contemporanee in processi veri, tutte allo stesso istante (fra un secondo): ogni corpo di $bodies è una
// richiesta. $auth: null per nessun token; un solo utente (array con la chiave 'bearer') per tutte le richieste; oppure una
// lista con un elemento per corpo (stesse chiavi di $bodies), ognuno un utente o null. Ogni altra forma è un errore.
// Ritorna [[codice HTTP, JSON], ...]
function parallelPost($port, $path, array $bodies, ?array $auth, $timeout = 30)
{
    $single = $auth === null || array_key_exists('bearer', $auth);
    if (!$single) {
        if (array_keys($auth) !== array_keys($bodies)) {
            throw new InvalidArgumentException("auth: la lista deve avere le stesse chiavi dei corpi, nello stesso ordine: corpi ["
                . implode(',', array_keys($bodies)) . "], auth [" . implode(',', array_keys($auth)) . "]");
        }
        foreach ($auth as $one) {
            authHeader($one);
        }
    }
    $start = microtime(true) + 1.0;
    $handles = [];
    foreach ($bodies as $i => $body) {
        $who = $single ? $auth : $auth[$i];
        $handles[$i] = startPost($port, $path, $body, $who, $start, $timeout);
    }
    $out = [];
    foreach ($handles as $handle) {
        $r = waitPost($handle);
        $out[] = [$r[0], $r[1]];
    }
    return $out;
}

// Settimana ISO ('oW', per esempio 202651) di $modify nel fuso $zone
function yearweek($zone, $modify = 'now')
{
    return (int) (new DateTime($modify, new DateTimeZone($zone)))->format('oW');
}
// true se oggi, nel fuso $zone, è lunedì o martedì: una salita dell'obiettivo vale subito, altrimenti dal lunedì dopo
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

// Chiusura del test: stampa la riga che tm_php_phase (tests/lib/throwaway_mysql.sh) somma, ed esce
function finishTest()
{
    global $checks, $fails;
    echo "\nCONTROLLI $checks FALLITI $fails\n";
    exit($fails > 0 ? 1 : 0);
}
