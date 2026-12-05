<?php
// Rate limiter per gli endpoint di autenticazione (login/register).
//
// Semantica "fixed-window counter": un contatore per chiave con scadenza.
// In SQL è un singolo statement atomico (INSERT ... ON DUPLICATE KEY UPDATE),
// l'equivalente diretto di INCR + EXPIRE di Redis. Un eventuale swap a Redis
// cambia solo la classe dietro l'interfaccia: la logica degli endpoint resta identica.

interface RateLimiterInterface
{
    // true se la chiave ha raggiunto/superato $max tentativi nella finestra corrente
    public function tooManyAttempts($key, $max);

    // Incrementa il contatore della chiave; crea o azzera la finestra di $decaySeconds
    // se la chiave è assente o scaduta
    public function hit($key, $decaySeconds);

    // Rimuove il contatore della chiave (es. dopo un accesso riuscito)
    public function clear($key);

    // Secondi mancanti allo scadere della finestra corrente (0 se non bloccata)
    public function availableIn($key);
}

class DbRateLimiter implements RateLimiterInterface
{
    private $conn;
    private $table_name = "gym_rate_limits";

    public function __construct($db)
    {
        $this->conn = $db;
    }

    public function tooManyAttempts($key, $max)
    {
        $query = "SELECT attempts FROM " . $this->table_name . "
                  WHERE rate_key = :key AND expires_at > NOW() LIMIT 1";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(':key', $key);
        $stmt->execute();
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row && (int)$row['attempts'] >= $max;
    }

    public function hit($key, $decaySeconds)
    {
        // Statement atomico: resetta la finestra se scaduta, altrimenti incrementa.
        // I placeholder :decay/:decay2 sono distinti perché i prepared statement
        // nativi (ATTR_EMULATE_PREPARES = false) non consentono di riusare lo stesso nome.
        $query = "INSERT INTO " . $this->table_name . " (rate_key, attempts, expires_at)
                  VALUES (:key, 1, DATE_ADD(NOW(), INTERVAL :decay SECOND))
                  ON DUPLICATE KEY UPDATE
                    attempts   = IF(expires_at < NOW(), 1, attempts + 1),
                    expires_at = IF(expires_at < NOW(), DATE_ADD(NOW(), INTERVAL :decay2 SECOND), expires_at)";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(':key', $key);
        $stmt->bindParam(':decay', $decaySeconds, PDO::PARAM_INT);
        $stmt->bindParam(':decay2', $decaySeconds, PDO::PARAM_INT);
        $stmt->execute();

        // Purge opportunistico dei record scaduti: limitazione della conservazione
        // (l'IP non resta oltre la finestra) senza bisogno di un cron job.
        if (mt_rand(1, 100) <= 2) {
            $this->conn->exec("DELETE FROM " . $this->table_name . " WHERE expires_at < NOW()");
        }
    }

    public function clear($key)
    {
        $query = "DELETE FROM " . $this->table_name . " WHERE rate_key = :key";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(':key', $key);
        $stmt->execute();
    }

    public function availableIn($key)
    {
        $query = "SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds
                  FROM " . $this->table_name . "
                  WHERE rate_key = :key AND expires_at > NOW() LIMIT 1";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(':key', $key);
        $stmt->execute();
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? max(0, (int)$row['seconds']) : 0;
    }
}

// Factory: punto unico dove in futuro si aggiunge RedisRateLimiter (stessa interfaccia).
// Driver selezionabile via env RATE_LIMITER_DRIVER (default 'db').
function rate_limiter($db)
{
    $driver = getenv('RATE_LIMITER_DRIVER') ?: 'db';
    switch ($driver) {
        // case 'redis': return new RedisRateLimiter(...); // se Redis è disponibile
        case 'db':
        default:
            return new DbRateLimiter($db);
    }
}

// Regole di throttling [max_tentativi, finestra_secondi], configurabili via env.
function rate_limit_rule($name)
{
    $rules = [
        // login per-IP: difesa brute-force globale per indirizzo
        'login_ip'    => [(int)(getenv('RL_LOGIN_IP_MAX')   ?: 20), (int)(getenv('RL_LOGIN_IP_DECAY')   ?: 900)],
        // login per IP+username: cap più stretto sul bersaglio specifico
        'login_user'  => [(int)(getenv('RL_LOGIN_USER_MAX') ?: 5),  (int)(getenv('RL_LOGIN_USER_DECAY') ?: 900)],
        // login per username da qualunque IP: ferma il brute force distribuito su un account
        'login_account' => [(int)(getenv('RL_LOGIN_ACCOUNT_MAX') ?: 10), (int)(getenv('RL_LOGIN_ACCOUNT_DECAY') ?: 900)],
        // register per-IP: anti registrazioni di massa
        'register_ip' => [(int)(getenv('RL_REGISTER_MAX')   ?: 10), (int)(getenv('RL_REGISTER_DECAY')   ?: 3600)],
        // disponibilità di username ed email al primo passo della registrazione, per IP
        'check_ip'    => [(int)(getenv('RL_CHECK_IP_MAX')   ?: 30), (int)(getenv('RL_CHECK_IP_DECAY')   ?: 900)],
        // recupero password: richieste di email per IP (per indirizzo non si conta: vedi PasswordReset::RECENT_SECONDS)
        'forgot_ip'    => [(int)(getenv('RL_FORGOT_IP_MAX')    ?: 10), (int)(getenv('RL_FORGOT_IP_DECAY')    ?: 3600)],
        // reset con token: tentativi per IP (il token ha 256 bit, è solo difesa in profondità)
        'reset_ip'     => [(int)(getenv('RL_RESET_IP_MAX')     ?: 20), (int)(getenv('RL_RESET_IP_DECAY')     ?: 900)],
        // codici di conferma dell'email sbagliati, per IP (il codice ha 6 cifre e 5 tentativi: argine in più)
        'email_code_ip' => [(int)(getenv('RL_EMAIL_CODE_IP_MAX') ?: 20), (int)(getenv('RL_EMAIL_CODE_IP_DECAY') ?: 900)],
        // codici di registrazione non utilizzabili (non validi, scaduti, esauriti), per IP: conta solo i fallimenti,
        // vale per register.php e check_availability.php insieme
        'signup_code_ip' => [(int)(getenv('RL_SIGNUP_CODE_IP_MAX') ?: 10), (int)(getenv('RL_SIGNUP_CODE_IP_DECAY') ?: 3600)],
        // password attuale (cambio password, cancellazione account): errori per account
        'password_check_user' => [(int)(getenv('RL_PASSWORD_CHECK_MAX') ?: 5), (int)(getenv('RL_PASSWORD_CHECK_DECAY') ?: 900)],
        // gruppi: anteprima e ingresso con codice per IP (anti tentativi sui codici),
        // creazione per utente (anti spam di gruppi)
        'group_join_ip'     => [(int)(getenv('RL_GROUP_JOIN_IP_MAX')     ?: 20), (int)(getenv('RL_GROUP_JOIN_IP_DECAY')     ?: 900)],
        'group_create_user' => [(int)(getenv('RL_GROUP_CREATE_USER_MAX') ?: 5),  (int)(getenv('RL_GROUP_CREATE_USER_DECAY') ?: 3600)],
        // esercizi personali: creazione per utente (anti spam nella coda di approvazione)
        'exercise_create_user' => [(int)(getenv('RL_EXERCISE_CREATE_USER_MAX') ?: 10), (int)(getenv('RL_EXERCISE_CREATE_USER_DECAY') ?: 3600)],
        // esercizi simili ("Forse cercavi"): ogni richiesta confronta il nome con tutto il catalogo, per IP
        'similar_ip' => [(int)(getenv('RL_SIMILAR_IP_MAX') ?: 60), (int)(getenv('RL_SIMILAR_IP_DECAY') ?: 60)],
        // salvataggi di allenamento: per utente (anti scritture a raffica)
        'workout_save_user' => [(int)(getenv('RL_WORKOUT_SAVE_USER_MAX') ?: 60), (int)(getenv('RL_WORKOUT_SAVE_USER_DECAY') ?: 3600)],
        // correzioni di una serie già salvata: per utente (anti scritture a raffica); non conta le richieste rifiutate ai controlli iniziali né le correzioni identiche; conta tutto quello che arriva alla transazione
        'set_correct_user' => [(int)(getenv('RL_SET_CORRECT_USER_MAX') ?: 60), (int)(getenv('RL_SET_CORRECT_USER_DECAY') ?: 3600)],
        // segnalazioni dei contenuti nei gruppi: per utente (anti spam di segnalazioni e di email)
        'report_user' => [(int)(getenv('RL_REPORT_USER_MAX') ?: 5), (int)(getenv('RL_REPORT_USER_DECAY') ?: 3600)],
    ];
    return $rules[$name];
}
