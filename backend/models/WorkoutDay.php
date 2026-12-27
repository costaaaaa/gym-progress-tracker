<?php
require_once __DIR__ . '/../config/api_helpers.php';
require_once __DIR__ . '/../lib/workout_gamification.php';

class WorkoutDay {
    // Database connection and table name
    private $conn;
    private $table_name = "gym_workout_days";

    // Object properties
    public $id;
    public $plan_id;
    public $name;
    public $day_order;
    public $created_at;
    public $updated_at;
    public $exercises = [];

    // Constructor with database connection
    public function __construct($db) {
        $this->conn = $db;
    }

    // Create new workout day
    public function create() {
        // Sanitize inputs
        $this->plan_id = htmlspecialchars(strip_tags($this->plan_id));
        // Niente htmlspecialchars: l'escape lo fa chi mostra il testo (vedi Exercise::create)
        $this->name = trim((string)$this->name);
        $this->day_order = htmlspecialchars(strip_tags($this->day_order));

        // Query to insert record
        $query = "INSERT INTO " . $this->table_name . "
                SET
                    plan_id = :plan_id,
                    name = :name,
                    day_order = :day_order";

        // Prepare query
        $stmt = $this->conn->prepare($query);

        // Bind values
        $stmt->bindParam(":plan_id", $this->plan_id);
        $stmt->bindParam(":name", $this->name);
        $stmt->bindParam(":day_order", $this->day_order);

        // Execute query
        if ($stmt->execute()) {
            $this->id = $this->conn->lastInsertId();
            return true;
        }

        return false;
    }

    // Read one workout day
    public function readOne() {
        // Query to read single record
        $query = "SELECT id, plan_id, name, day_order, created_at, updated_at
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
            $this->plan_id = $row['plan_id'];
            $this->name = $row['name'];
            $this->day_order = $row['day_order'];
            $this->created_at = $row['created_at'];
            $this->updated_at = $row['updated_at'];
            return true;
        }

        return false;
    }

    // Rinomina il giorno ($this->id): cambia solo il nome ($this->name, già ripulito da chi chiama), né l'ordine
    // né il resto. Ritorna true se la richiesta è andata a buon fine (anche con lo stesso nome di prima).
    public function rename() {
        $stmt = $this->conn->prepare("UPDATE " . $this->table_name . " SET name = :name WHERE id = :id");
        $stmt->bindValue(":name", (string)$this->name);
        $stmt->bindValue(":id", (int)$this->id, PDO::PARAM_INT);

        return $stmt->execute();
    }

    // Ordine dei blocchi di chi scrive i giorni di una scheda. Chi cambia i giorni della scheda attiva o la scheda attiva
    // (create_days.php, delete() qui sotto, creare, attivare o eliminare una scheda: with_auto_goal_change) prende prima la riga
    // dell'utente e poi quella di gym_user_gamification; chi riordina (move) comincia dalla scheda. Poi la riga della scheda e i
    // giorni della scheda in ordine (day_order, id), tutti FOR UPDATE (create_days.php i giorni li legge senza blocco);
    // WorkoutExercise::create() blocca la scheda e poi il giorno. L'eliminazione di una scheda blocca l'utente, la riga di
    // gamification, le schede (in ordine di id) e poi cancella i giorni (WorkoutPlan::deleteDaysAndExercises); quella
    // dell'account l'utente, le schede e i giorni, senza la riga di gamification: la scheda viene sempre prima dei giorni.
    // Da chiamare dentro una transazione aperta. Lettura senza blocco per sapere la scheda (leggere i giorni FOR UPDATE senza
    // il blocco della scheda dava stalli: gap lock), poi si blocca la scheda: se è sparita, o il giorno non c'è più perché un'altra
    // richiesta l'ha eliminato mentre aspettavamo, ritorna null (il chiamante annulla). Altrimenti i giorni della scheda,
    // nell'ordine, come righe { id, name, day_order }.
    private function lockPlanDays($id) {
        $stmt = $this->conn->prepare("SELECT plan_id FROM " . $this->table_name . " WHERE id = ?");
        $stmt->execute([(int)$id]);
        $plan_id = $stmt->fetchColumn();
        if ($plan_id === false) {
            return null;
        }
        $stmt = $this->conn->prepare("SELECT id FROM gym_workout_plans WHERE id = ? FOR UPDATE");
        $stmt->execute([(int)$plan_id]);
        if ($stmt->fetchColumn() === false) {
            return null;
        }

        $stmt = $this->conn->prepare("SELECT id, name, day_order FROM " . $this->table_name . " WHERE plan_id = ? ORDER BY day_order, id FOR UPDATE");
        $stmt->execute([(int)$plan_id]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        return in_array((int)$id, array_map('intval', array_column($rows, 'id')), true) ? $rows : null;
    }

    // Elimina il giorno ($this->id) con i suoi esercizi e le serie pianificate, e rinumera i giorni
    // rimasti (day_order 1..n, ordine conservato). In una transazione, con cancellazioni esplicite dal
    // basso (serie pianificate, esercizi, giorno): su MySQL 9.7 le cascate lunghe possono lasciare righe
    // orfane (WorkoutPlan::deleteDaysAndExercises fa lo stesso per esercizi e giorni di una scheda).
    // Blocchi come in lockPlanDays: controllo dell'ultimo giorno e rinumerazione non si accavallano con un'altra
    // eliminazione, un riordino o un'aggiunta, e un giorno aggiunto non lascia un buco nell'ordine. Ritorna 'deleted',
    // 'last_day' (l'ultimo giorno di una scheda non si elimina) o 'not_found' (già eliminato); su errore annulla tutto
    // e rilancia l'eccezione.
    // $user_id è il proprietario del giorno (lo sa chi chiama): se la scheda è quella attiva l'obiettivo automatico scende, e il
    // cambio si registra da with_auto_goal_change (lib/workout_gamification.php), che prende i blocchi dell'utente e della riga di
    // gamification prima di quelli della scheda e dei giorni. Chi cambia il numero dei giorni prende prima l'utente, quindi
    // lo snapshot, che si apre con la prima lettura senza blocco (l'obiettivo di prima, letto da with_auto_goal_change prima
    // di $change e quindi di lockPlanDays), vede già tutto quello che è confermato.
    public function delete(int $user_id) {
        $id = (int)$this->id;
        $outcome = 'deleted';
        $this->conn->beginTransaction();
        try {
            $done = with_auto_goal_change($this->conn, $user_id, function () use ($id, &$outcome) {
                $rows = $this->lockPlanDays($id);
                if ($rows === null) {
                    $outcome = 'not_found';
                    return false;
                }
                $day_ids = array_map('intval', array_column($rows, 'id'));
                if (count($day_ids) <= 1) {
                    $outcome = 'last_day';
                    return false;
                }

                $this->conn->prepare("DELETE ps FROM gym_workout_plan_sets ps
                                      JOIN gym_workout_exercises e ON e.id = ps.workout_exercise_id
                                      WHERE e.day_id = ?")->execute([$id]);
                $this->conn->prepare("DELETE FROM gym_workout_exercises WHERE day_id = ?")->execute([$id]);
                $this->conn->prepare("DELETE FROM " . $this->table_name . " WHERE id = ?")->execute([$id]);

                $update = $this->conn->prepare("UPDATE " . $this->table_name . " SET day_order = ? WHERE id = ?");
                $order = 0;
                foreach ($day_ids as $day_id) {
                    if ($day_id !== $id) {
                        $update->execute([++$order, $day_id]);
                    }
                }
                return true;
            });
            if ($done === null) {
                // L'utente non c'è più (account eliminato nel frattempo)
                $this->conn->rollBack();
                return 'not_found';
            }
            if ($done === false) {
                $this->conn->rollBack();
                return $outcome;
            }

            $this->conn->commit();
            return 'deleted';
        } catch (Exception $e) {
            if ($this->conn->inTransaction()) {
                $this->conn->rollBack();
            }
            throw $e;
        }
    }

    // Sposta il giorno ($this->id) di un posto nella sua scheda, $direction 'up' o 'down' (già controllata da chi chiama):
    // scambia con il vicino nell'ordine (day_order, id), rinumera i giorni 1..n e scrive solo le righe il cui day_order
    // cambia (con buchi o pareggi la scheda torna in ordine). Cambia solo day_order: nomi ed esercizi restano con il loro
    // giorno. Primo «su» o ultimo «giù»: niente da fare e niente scritto. Nessun indice unico su (plan_id, day_order):
    // lo scambio non può violarlo. Blocchi come in lockPlanDays, in una transazione. Ritorna i giorni della scheda
    // nell'ordine di adesso, come { id, name, day_order }, o null se il giorno non c'è più (eliminato mentre si aspettava);
    // su errore annulla tutto e rilancia l'eccezione.
    public function move($direction) {
        $id = (int)$this->id;
        $this->conn->beginTransaction();
        try {
            $rows = $this->lockPlanDays($id);
            if ($rows === null) {
                $this->conn->rollBack();
                return null;
            }

            $index = array_search($id, array_map('intval', array_column($rows, 'id')), true);
            $neighbour = $direction === 'up' ? $index - 1 : $index + 1;
            if (!isset($rows[$neighbour])) {
                $this->conn->rollBack();
                return self::daysOf($rows);
            }

            [$rows[$index], $rows[$neighbour]] = [$rows[$neighbour], $rows[$index]];
            $update = $this->conn->prepare("UPDATE " . $this->table_name . " SET day_order = ? WHERE id = ?");
            foreach ($rows as $i => $row) {
                if ((int)$row['day_order'] !== $i + 1) {
                    $update->execute([$i + 1, (int)$row['id']]);
                    $rows[$i]['day_order'] = $i + 1;
                }
            }

            $this->conn->commit();
            return self::daysOf($rows);
        } catch (Exception $e) {
            if ($this->conn->inTransaction()) {
                $this->conn->rollBack();
            }
            throw $e;
        }
    }

    // Righe { id, name, day_order } dei giorni, con i numeri come interi
    private static function daysOf(array $rows) {
        return array_map(function ($row) {
            return array('id' => (int)$row['id'], 'name' => $row['name'], 'day_order' => (int)$row['day_order']);
        }, $rows);
    }
}