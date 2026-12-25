<?php
// deleteAccount() usa WorkoutPlan::deleteDaysAndExercises()
require_once __DIR__ . '/WorkoutPlan.php';
// readById() calcola la proposta di un modulo con module_to_offer()
require_once __DIR__ . '/../lib/home_rules.php';
require_once __DIR__ . '/../lib/plate_rules.php';

class User
{
    // Database connection and table name
    private $conn;
    private $table_name = "gym_users";

    // Regola dello username: registrazione, controllo al primo passo, cambio d'ufficio
    const USERNAME_PATTERN = '/^[a-zA-Z0-9]{3,50}$/';

    // Object properties
    public $id;
    public $username;
    public $email;
    public $password;
    public $created_at;
    public $updated_at;
    public $rest_timer_enabled; // Preferenza timer di recupero nella modalità Focus
    public $password_changed_at;
    public $age;
    public $gender;
    public $experience_years;
    public $birth_date;
    public $training_start_date;
    public $locale = 'it';
    public $weight_unit = 'kg';
    // Moduli facoltativi (colonne module_<chiave>): chiave => attivo. «Non attivo» è solo visualizzazione.
    const MODULES = array('body', 'recovery', 'levels', 'groups', 'ai');
    public $modules = array('body' => true, 'recovery' => true, 'levels' => true, 'groups' => true, 'ai' => true);
    public $modules_chosen = false; // true se l'utente ha già fatto la sua scelta (modules_chosen_at pieno)
    // Blocchi della Home che l'utente può spostare e nascondere (home_layout), e moduli che la Home può proporre,
    // nell'ordine in cui si propongono (module_offers_declined = quelli rifiutati)
    const HOME_BLOCKS = array('last', 'levels', 'groups', 'recovery', 'body');
    const MODULE_OFFERS = array('body', 'levels', 'groups', 'recovery');
    public $home_layout = null; // elenco [{key, hidden, large}] salvato, o null = predefinito
    public $module_offer = null; // la chiave del modulo da proporre ora (module_to_offer), o null
    // Visibilità nei gruppi (colonne group_show_<chiave>), valori salvati: chiave => mostrato agli altri membri
    const GROUP_VISIBILITY = array('workouts', 'volume', 'streak', 'level');
    public $group_visibility = array('workouts' => true, 'volume' => true, 'streak' => true, 'level' => true);
    // Strumenti della serie del Focus (colonne focus_tool_<chiave>), valori salvati: chiave => acceso
    const FOCUS_TOOLS = array('technique', 'suggested_weight', 'plates');
    public $focus_tools = array('technique' => true, 'suggested_weight' => true, 'plates' => true);
    // Calcolatore dei dischi: preferenze salvate (null = tutto predefinito) e bilanciere scelto per esercizio (id => chiave)
    public $plate_setup = null;
    public $exercise_bars = array();

    // Helper per calcolare l'età dalla data di nascita
    public function calculateAge()
    {
        if (!$this->birth_date) return null;
        $birthDate = new DateTime($this->birth_date);
        $today = user_today();
        return $today->diff($birthDate)->y;
    }

    // Helper per calcolare gli anni di esperienza dalla data di inizio allenamento
    public function calculateExperienceYears()
    {
        if (!$this->training_start_date) return 0;
        $startDate = new DateTime($this->training_start_date);
        $today = user_today();
        $diff = $today->diff($startDate);
        // Calcola anni + frazione di anno (mesi / 12)
        return $diff->y + round($diff->m / 12, 1);
    }

    // Constructor with database connection
    public function __construct($db)
    {
        $this->conn = $db;
    }

    // Le colonne dei moduli per una SELECT: «module_body, module_recovery, ...»
    public static function moduleColumns()
    {
        return implode(', ', array_map(function ($key) { return 'module_' . $key; }, self::MODULES));
    }

    // Riempie $modules da una riga con le colonne di moduleColumns()
    private function setModulesFromRow(array $row)
    {
        foreach (self::MODULES as $key) {
            $this->modules[$key] = (bool)$row['module_' . $key];
        }
    }

    // Le colonne della visibilità nei gruppi per una SELECT: «group_show_workouts, group_show_volume, ...»
    public static function groupVisibilityColumns()
    {
        return implode(', ', array_map(function ($key) { return 'group_show_' . $key; }, self::GROUP_VISIBILITY));
    }

    // Le colonne degli strumenti della serie per una SELECT: «focus_tool_technique, focus_tool_suggested_weight, focus_tool_plates»
    public static function focusToolColumns()
    {
        return implode(', ', array_map(function ($key) { return 'focus_tool_' . $key; }, self::FOCUS_TOOLS));
    }

    // Valori effettivi della visibilità nei gruppi da una riga con le colonne di groupVisibilityColumns() e module_levels:
    // il volume vale solo con gli allenamenti mostrati, streak e livello solo con il modulo Livelli attivo.
    // I valori salvati non cambiano quando cambia il dato da cui dipendono.
    public static function effectiveGroupVisibility(array $row)
    {
        $levels = (bool)$row['module_levels'];
        return array(
            'workouts' => (bool)$row['group_show_workouts'],
            'volume' => (bool)$row['group_show_workouts'] && (bool)$row['group_show_volume'],
            'streak' => $levels && (bool)$row['group_show_streak'],
            'level' => $levels && (bool)$row['group_show_level'],
        );
    }

    // Create new user record
    public function create()
    {
        try {
            // Validate inputs
            if (!$this->validateInputs()) {
                error_log("User validation failed");
                return false;
            }

            // Sanitize inputs (la password NON va sanitizzata: viene hashata, mai stampata).
            // L'email non si trasforma in HTML: un apostrofo diventerebbe &#039; e il recupero
            // password non la troverebbe più. Il formato lo garantisce validateInputs().
            $this->username = htmlspecialchars(strip_tags($this->username));
            $this->email = strtolower(trim($this->email));

            // Check if username or email already exists
            if ($this->usernameExists() || $this->emailExists()) {
                error_log("Registration rejected: username or email already exists");
                return false;
            }

            // Hash the password with bcrypt before storing
            $password_hash = password_hash($this->password, PASSWORD_BCRYPT);

            // Query to insert record
            $query = "INSERT INTO " . $this->table_name . "
                    SET
                        username = :username,
                        email = :email,
                        password = :password,
                        birth_date = :birth_date,
                        gender = :gender,
                        training_start_date = :training_start_date,
                        locale = :locale,
                        weight_unit = :weight_unit,
                        " . implode(', ', array_map(function ($key) { return 'module_' . $key . ' = 0'; }, self::MODULES)) . "";

            // Prepare query
            $stmt = $this->conn->prepare($query);

            // Bind values
            $stmt->bindParam(":username", $this->username);
            $stmt->bindParam(":email", $this->email);
            $stmt->bindParam(":password", $password_hash);
            $stmt->bindParam(":birth_date", $this->birth_date);
            $stmt->bindParam(":gender", $this->gender);
            $stmt->bindParam(":training_start_date", $this->training_start_date);
            $stmt->bindParam(":locale", $this->locale);
            $stmt->bindParam(":weight_unit", $this->weight_unit);

            // Execute query
            if ($stmt->execute()) {
                $this->id = $this->conn->lastInsertId();
                // Un account nuovo nasce con tutti i moduli non attivi (i default delle colonne restano 1: servono agli account esistenti)
                $this->modules = array_fill_keys(self::MODULES, false);
                return true;
            }

            error_log("Failed to execute user creation query");
            return false;
        } catch (PDOException $e) {
            error_log("Database error during user creation: " . $e->getMessage());
            throw $e;
        }
    }

    // Check if username exists
    public function usernameExists()
    {
        $query = "SELECT id, username, password
                FROM " . $this->table_name . "
                WHERE username = ?
                LIMIT 0,1";

        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(1, $this->username);
        $stmt->execute();

        return $stmt->rowCount() > 0;
    }

    // Cambia lo username d'ufficio (segnalazioni, pagina admin): stesse regole della registrazione.
    // Ritorna 'ok', 'invalid' o 'taken'. Sessioni e token restano validi: sono legati all'id.
    public function changeUsername($user_id, $username)
    {
        if (!is_string($username) || !preg_match(self::USERNAME_PATTERN, $username)) {
            return 'invalid';
        }
        $stmt = $this->conn->prepare("SELECT 1 FROM " . $this->table_name . " WHERE username = ? AND id <> ? LIMIT 1");
        $stmt->execute([$username, (int)$user_id]);
        if ($stmt->fetchColumn()) {
            return 'taken';
        }
        try {
            $this->conn->prepare("UPDATE " . $this->table_name . " SET username = ? WHERE id = ?")->execute([$username, (int)$user_id]);
        } catch (PDOException $e) {
            // Indice unico: un altro account ha preso il nome fra il controllo e l'UPDATE
            if ($e->getCode() === '23000') return 'taken';
            throw $e;
        }
        return 'ok';
    }

    // Check if email exists
    public function emailExists()
    {
        $query = "SELECT id, username, password
                FROM " . $this->table_name . "
                WHERE email = ?
                LIMIT 0,1";

        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(1, $this->email);
        $stmt->execute();

        return $stmt->rowCount() > 0;
    }

    // Validate user inputs
    private function validateInputs()
    {
        // Validate username (alphanumeric, 3-50 characters)
        if (!preg_match(self::USERNAME_PATTERN, $this->username)) {
            error_log("Username validation failed: must be alphanumeric, 3-50 characters");
            return false;
        }

        // Validate email
        if (!filter_var($this->email, FILTER_VALIDATE_EMAIL)) {
            error_log("Email validation failed: invalid format");
            return false;
        }

        // Validate password (at least 8 characters)
        if (strlen($this->password) < 8) {
            error_log("Password validation failed: too short");
            return false;
        }

        return true;
    }

    // Login user
    public function login()
    {
        // Query to read single record
        $query = "SELECT id, username, email, password, password_legacy, " . self::moduleColumns() . ", modules_chosen_at
                FROM " . $this->table_name . "
                WHERE username = ?
                LIMIT 0,1";

        // Prepare query statement
        $stmt = $this->conn->prepare($query);

        // Bind username
        $stmt->bindParam(1, $this->username);

        // Execute query
        $stmt->execute();

        // Get retrieved row
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        // If user exists, verify password
        if ($row) {
            $this->id = $row['id'];
            $this->username = $row['username'];
            $this->email = $row['email'];
            $this->setModulesFromRow($row);
            $this->modules_chosen = $row['modules_chosen_at'] !== null;

            if ($this->verifyPassword($this->password, $row['password'], (bool)$row['password_legacy'])) {
                // Hash legacy (bcrypt di SHA-256): al primo accesso torna a un bcrypt normale
                if ($row['password_legacy']) {
                    $this->persistPasswordHash(password_hash($this->password, PASSWORD_BCRYPT));
                }
                $this->touchLastLogin();
                return true;
            }
        }

        return false;
    }

    // Verifica una password in chiaro contro l'hash salvato. Con $legacy = true l'hash e'
    // bcrypt(sha256(password)): e' il vecchio SHA-256 senza salt avvolto in bcrypt dallo
    // script tools/wrap_legacy_hashes.php.
    private function verifyPassword($plain_password, $stored_hash, $legacy = false)
    {
        if ($legacy) {
            return password_verify(hash('sha256', $plain_password), $stored_hash);
        }
        return password_verify($plain_password, $stored_hash);
    }

    // True se $password è quella dell'utente $user_id (cambio di indirizzo email)
    public function checkPassword($user_id, $password)
    {
        $stmt = $this->conn->prepare("SELECT password, password_legacy FROM " . $this->table_name . " WHERE id = ? LIMIT 1");
        $stmt->execute([$user_id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row && $this->verifyPassword($password, $row['password'], (bool)$row['password_legacy']);
    }

    // Aggiorna l'hash della password salvato e azzera il flag legacy.
    private function persistPasswordHash($password_hash)
    {
        $query = "UPDATE " . $this->table_name . " SET password = :password, password_legacy = 0, updated_at = NOW() WHERE id = :id";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(':password', $password_hash);
        $stmt->bindParam(':id', $this->id);
        $stmt->execute();
    }

    // Registra l'ultimo accesso (serve alla conservazione dei dati).
    private function touchLastLogin()
    {
        $stmt = $this->conn->prepare("UPDATE " . $this->table_name . " SET last_login_at = NOW() WHERE id = ?");
        $stmt->bindParam(1, $this->id);
        $stmt->execute();
    }

    // Get user by ID
    public function readOne()
    {
        // Query to read single record
        $query = "SELECT id, username, email, created_at, updated_at
                FROM " . $this->table_name . "
                WHERE id = ?
                LIMIT 0,1";

        // Prepare query statement
        $stmt = $this->conn->prepare($query);

        // Bind ID
        $stmt->bindParam(1, $this->id);

        // Execute query
        $stmt->execute();

        // Get retrieved row
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($row) {
            // Set values to object properties
            $this->id = $row['id'];
            $this->username = $row['username'];
            $this->email = $row['email'];
            $this->created_at = $row['created_at'];
            $this->updated_at = $row['updated_at'];
            return true;
        }

        return false;
    }

    // Change user password
    public function changePassword($current_password, $new_password)
    {
        // Controlliamo prima che l'utente esista e l'ID sia valido
        if (!$this->id) {
            error_log("Change password failed: No user ID provided");
            return false;
        }

        // Verifichiamo che la nuova password sia diversa dalla password attuale
        if ($current_password === $new_password) {
            error_log("Change password failed: New password is the same as current password for user ID {$this->id}");
            return false;
        }

        // Recuperiamo la password corrente dal database
        $query = "SELECT password, password_legacy FROM " . $this->table_name . " WHERE id = ? LIMIT 0,1";

        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(1, $this->id);
        $stmt->execute();

        if ($stmt->rowCount() == 0) {
            error_log("Change password failed: user not found");
            return false;
        }

        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        $saved_password = $row['password'];

        // Verifichiamo che la password corrente sia corretta
        if (!$this->verifyPassword($current_password, $saved_password, (bool)$row['password_legacy'])) {
            error_log("Change password failed: current password is incorrect");
            return false;
        }

        // La nuova password viene sempre salvata come hash bcrypt
        $password_hash = password_hash($new_password, PASSWORD_BCRYPT);

        // Aggiorniamo la password nel database
        $query = "UPDATE " . $this->table_name . " SET password = :password, password_legacy = 0, password_changed_at = NOW(), updated_at = NOW() WHERE id = :id";

        $stmt = $this->conn->prepare($query);

        // Bind parameters
        $stmt->bindParam(':password', $password_hash);
        $stmt->bindParam(':id', $this->id);

        // Eseguiamo la query
        if ($stmt->execute()) {
            return true;
        }

        error_log("Change password failed: Database error for user ID {$this->id}");
        return false;
    }
    public function readById($id)
    {
        $query = "SELECT id, username, email, created_at, rest_timer_enabled, birth_date, gender, training_start_date, locale, weight_unit, " . self::moduleColumns() . ", modules_chosen_at, " . self::groupVisibilityColumns() . ", home_layout, module_offers_declined, module_offer_at, " . self::focusToolColumns() . ", plate_setup, exercise_bars, NOW() AS db_now, password_changed_at FROM " . $this->table_name . " WHERE id = ? LIMIT 1";
        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(1, $id);
        $stmt->execute();

        if ($stmt->rowCount() > 0) {
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            $this->id = $row['id'];
            $this->username = $row['username'];
            $this->email = $row['email'];
            $this->created_at = $row['created_at'];
            $this->rest_timer_enabled = (bool)$row['rest_timer_enabled'];
            $this->birth_date = $row['birth_date'];
            $this->gender = $row['gender'];
            $this->training_start_date = $row['training_start_date'];
            $this->locale = $row['locale'];
            $this->weight_unit = $row['weight_unit'];
            $this->setModulesFromRow($row);
            $this->modules_chosen = $row['modules_chosen_at'] !== null;
            foreach (self::GROUP_VISIBILITY as $key) {
                $this->group_visibility[$key] = (bool)$row['group_show_' . $key];
            }
            foreach (self::FOCUS_TOOLS as $key) {
                $this->focus_tools[$key] = (bool)$row['focus_tool_' . $key];
            }
            $this->home_layout = home_layout_stored($row['home_layout']);
            $this->plate_setup = plate_setup_stored($row['plate_setup']);
            $this->exercise_bars = exercise_bars_stored($row['exercise_bars']);
            $declined = json_decode((string) $row['module_offers_declined'], true);
            $this->module_offer = module_to_offer($this->modules, $row['modules_chosen_at'], is_array($declined) ? $declined : array(),
                $row['module_offer_at'], $row['db_now']);
            $this->password_changed_at = $row['password_changed_at'];
            
            // Calcolo dinamico per il frontend
            $this->age = $this->calculateAge();
            $this->experience_years = $this->calculateExperienceYears();
            return true;
        }
        return false;
    }

    // Aggiorna le impostazioni del profilo dell'utente. Aggiornamento parziale: si scrivono
    // solo le chiavi presenti in $fields (rest_timer_enabled, birth_date, gender,
    // training_start_date, locale, weight_unit, module_<chiave>, group_show_<chiave>, focus_tool_<chiave>); quelle assenti restano come sono.
    // 'home_layout' => elenco già validato (home_layout_valid) o null; 'module_offer_answer' => ['key' => una di MODULE_OFFERS,
    // 'accepted' => bool]: scrive module_offer_at = NOW() e attiva il modulo (accettato) o lo aggiunge ai rifiutati, senza doppioni.
    // 'modules_chosen' => true scrive modules_chosen_at = NOW() solo se è ancora NULL (nella stessa UPDATE dei moduli).
    // 'plate_setup' => array già validato (plate_setup_valid) o null: sostituisce l'intero e toglie da exercise_bars le voci
    // che puntano a un bilanciere che non esiste più (nella stessa UPDATE, con la riga bloccata).
    public function updateProfile(array $fields)
    {
        if (!$this->id) {
            error_log("Update profile failed: No user ID provided");
            return false;
        }

        $allowed = array('rest_timer_enabled', 'birth_date', 'gender', 'training_start_date', 'locale', 'weight_unit');
        $flags = array('rest_timer_enabled');
        foreach (self::MODULES as $key) {
            $allowed[] = 'module_' . $key;
            $flags[] = 'module_' . $key;
        }
        foreach (self::GROUP_VISIBILITY as $key) {
            $allowed[] = 'group_show_' . $key;
            $flags[] = 'group_show_' . $key;
        }
        foreach (self::FOCUS_TOOLS as $key) {
            $allowed[] = 'focus_tool_' . $key;
            $flags[] = 'focus_tool_' . $key;
        }
        try {
            $sets = array();
            $values = array();
            if (array_key_exists('home_layout', $fields)) {
                $sets[] = "home_layout = :home_layout";
                $values['home_layout'] = $fields['home_layout'] === null ? null : json_encode($fields['home_layout']);
            }
            $plate_lock = array_key_exists('plate_setup', $fields);
            if ($plate_lock) {
                $this->conn->beginTransaction();
                $stmt = $this->conn->prepare("SELECT exercise_bars FROM " . $this->table_name . " WHERE id = ? FOR UPDATE");
                $stmt->execute(array($this->id));
                $bars = plate_bars_prune(exercise_bars_stored($stmt->fetchColumn() ?: null), $fields['plate_setup']);
                $sets[] = "plate_setup = :plate_setup";
                $values['plate_setup'] = $fields['plate_setup'] === null ? null : json_encode($fields['plate_setup']);
                $sets[] = "exercise_bars = :exercise_bars";
                $values['exercise_bars'] = empty($bars) ? null : json_encode((object) $bars);
            }
            // La chiave finisce nel testo SQL: si riscontra qui con MODULE_OFFERS (un valore diverso non scrive nulla)
            $answer = $fields['module_offer_answer'] ?? null;
            if (!empty($answer) && in_array($answer['key'] ?? null, self::MODULE_OFFERS, true)) {
                $sets[] = "module_offer_at = NOW()";
                if ($answer['accepted']) {
                    $sets[] = "module_" . $answer['key'] . " = 1";
                } else {
                    $declined_sql = "COALESCE(module_offers_declined, JSON_ARRAY())";
                    $sets[] = "module_offers_declined = IF(JSON_CONTAINS($declined_sql, JSON_QUOTE(:offer_key_a)), $declined_sql, JSON_ARRAY_APPEND($declined_sql, '$', :offer_key_b))";
                    $values['offer_key_a'] = $values['offer_key_b'] = $answer['key'];
                }
            }
            foreach ($allowed as $column) {
                if (array_key_exists($column, $fields)) {
                    $sets[] = "$column = :$column";
                    $values[$column] = in_array($column, $flags, true)
                        ? ($fields[$column] ? 1 : 0)
                        : $fields[$column];
                }
            }
            if (!empty($fields['modules_chosen'])) {
                $sets[] = "modules_chosen_at = COALESCE(modules_chosen_at, NOW())";
            }
            if (empty($sets)) {
                return true;
            }

            $query = "UPDATE " . $this->table_name . " SET " . implode(', ', $sets) . ", updated_at = NOW() WHERE id = :id";
            $stmt = $this->conn->prepare($query);
            foreach ($values as $column => $value) {
                $stmt->bindValue(":$column", $value, in_array($column, $flags, true) ? PDO::PARAM_INT : PDO::PARAM_STR);
            }
            $stmt->bindValue(':id', $this->id, PDO::PARAM_INT);

            if ($stmt->execute()) {
                if ($plate_lock) $this->conn->commit();
                // Rilegge il profilo: rest_timer_enabled, data, sesso, eta' e anni di esperienza aggiornati
                return $this->readById($this->id);
            }

            if ($plate_lock) $this->conn->rollBack();
            error_log("Update profile failed: Database error for user ID {$this->id}");
            return false;
        } catch (Exception $e) {
            // Con PDO::ERRMODE_EXCEPTION execute() non restituisce false: un errore arriva qui, con la transazione ancora aperta
            if ($this->conn->inTransaction()) {
                $this->conn->rollBack();
            }
            error_log("Update profile failed: " . $e->getMessage());
            return false;
        }
    }

    // Elimina l'account dopo aver verificato la password. Ritorna true se l'account è stato eliminato e false SOLO se la
    // password è sbagliata (chi chiama la conta come tentativo). Id mancante, utente non trovato ed eliminazione non
    // riuscita lanciano un'eccezione: non sono colpa della password.
    public function deleteAccount($password)
    {
        // Controlliamo prima che l'utente esista e l'ID sia valido
        if (!$this->id) {
            throw new Exception("Delete account failed: No user ID provided");
        }

        // Recuperiamo la password corrente dal database
        $query = "SELECT password, password_legacy FROM " . $this->table_name . " WHERE id = ? LIMIT 0,1";

        $stmt = $this->conn->prepare($query);
        $stmt->bindParam(1, $this->id);
        $stmt->execute();

        if ($stmt->rowCount() == 0) {
            throw new Exception("Delete account failed: user not found for ID {$this->id}");
        }

        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        $saved_password = $row['password'];

        // Verifichiamo che la password sia corretta
        if (!$this->verifyPassword($password, $saved_password, (bool)$row['password_legacy'])) {
            error_log("Delete account failed: password is incorrect");
            return false;
        }

        // deleteRecords() ha già scritto nel log il perché
        if ($this->deleteRecords() !== true) {
            throw new Exception("Delete account failed: records not deleted for ID {$this->id}");
        }
        return true;
    }

    // Elimina l'account e i suoi dati senza chiedere la password: da chiamare solo dopo aver verificato
    // la password (deleteAccount) o per la pulizia notturna degli account mai confermati (tools/purge.php).
    // $only_unconfirmed: dentro la stessa transazione, con la riga utente bloccata (FOR UPDATE), si ricontrolla che
    // l'account sia ancora non confermato, non admin e al secondo avviso; altrimenti non si elimina nulla e si
    // restituisce null (chi conferma tra il controllo e l'eliminazione non viene eliminato).
    public function deleteRecords($only_unconfirmed = false)
    {
        if (!$this->id) {
            error_log("Delete account failed: No user ID provided");
            return false;
        }

        try {
            // Iniziamo una transazione per garantire l'integrità dei dati.
            // I dati correlati sono rimossi dai vincoli ON DELETE CASCADE, tranne giorni ed esercizi delle schede.
            $this->conn->beginTransaction();

            // Prima la riga dell'utente, poi le schede e i giorni (WorkoutPlan::deleteDaysAndExercises): è l'ordine di chi
            // crea e attiva le schede e di chi elimina una scheda, così le richieste contemporanee si mettono in fila.
            if ($only_unconfirmed) {
                $lock = $this->conn->prepare("SELECT id FROM " . $this->table_name . "
                    WHERE id = ? AND email_verified_at IS NULL AND unverified_notice_stage = 2 AND is_admin = 0 FOR UPDATE");
                $lock->execute([$this->id]);
                if ($lock->fetchColumn() === false) {
                    $this->conn->rollBack();
                    return null;
                }
            } else {
                $lock = $this->conn->prepare("SELECT id FROM " . $this->table_name . " WHERE id = ? FOR UPDATE");
                $lock->execute([$this->id]);
                if ($lock->fetchColumn() === false) {
                    $this->conn->rollBack();
                    error_log("Delete account failed: user not found for ID {$this->id}");
                    return false;
                }
            }

            (new WorkoutPlan($this->conn))->deleteDaysAndExercises($this->id);

            // Gli esercizi personali non approvati sono dati suoi e li vede solo lui: si cancellano.
            // Quelli approvati restano nel catalogo di tutti (created_by diventa NULL).
            $stmt = $this->conn->prepare("DELETE FROM gym_exercises WHERE created_by = ? AND status <> 'approved'");
            $stmt->execute([$this->id]);

            // Dell'uso di un codice di registrazione restano solo quelli applicati (contano il posto, user_id diventa NULL
            // per la chiave esterna); quelli in attesa o mancati non servono a nulla e vanno via con l'account.
            $stmt = $this->conn->prepare("DELETE FROM gym_signup_code_uses WHERE user_id = ? AND status <> 'applied'");
            $stmt->execute([$this->id]);

            $query = "DELETE FROM " . $this->table_name . " WHERE id = ?";
            $stmt = $this->conn->prepare($query);
            $stmt->bindParam(1, $this->id);

            if ($stmt->execute() && $stmt->rowCount() === 1) {
                $this->conn->commit();
                return true;
            }

            $this->conn->rollBack();
            error_log("Delete account failed: Database error for user ID {$this->id}");
            return false;
        } catch (Exception $e) {
            if ($this->conn->inTransaction()) {
                $this->conn->rollBack();
            }
            error_log("Delete account failed: " . $e->getMessage());
            return false;
        }
    }
}
