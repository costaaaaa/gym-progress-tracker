# Aggiornamento della struttura del database per Gym Progress Tracker

> Questo documento è storico: descrive la migrazione una tantum verso `gym_workout_sets`. Oggi la
> tabella è già nello schema completo (`backend/database/gym_progress_tracker.sql`) e nelle
> migrazioni cumulative (`backend/database/schema_alter_migrations.sql`): per installare o
> aggiornare il database segui la sezione "Setup e aggiornamento del database" del
> [README](README.md). Il file `database_update.sql` citato qui sotto non esiste più.

Questo aggiornamento corregge gli ID inconsistenti degli esercizi tra le tabelle `gym_exercises` e `gym_workout_history` con una struttura relazionale.

## Panoramica dei cambiamenti

1. Nuova tabella `gym_workout_sets`
   - Memorizza ogni set di esercizi in modo relazionale
   - Si collega direttamente agli ID corretti in `gym_exercises`

2. Modifica alle API
   - L'API di registrazione degli allenamenti ora utilizza la nuova struttura
   - L'API di lettura supporta sia il vecchio che il nuovo formato (retrocompatibilità)

3. Nuovo modello per i set di allenamento
   - Aggiunto `WorkoutSet.php` per gestire i set di allenamento

## Istruzioni per l'aggiornamento

### 1. Backup del database

**IMPORTANTE**: prima di procedere, esegui un backup completo del database.

```sql
mysqldump -u username -p database_name > backup_before_upgrade.sql
```

### 2. Creazione della nuova tabella

Esegui il seguente script SQL:

```sql
CREATE TABLE IF NOT EXISTS `gym_workout_sets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `workout_history_id` int(11) NOT NULL,
  `exercise_id` int(11) NOT NULL,
  `set_number` int(11) NOT NULL,
  `weight` decimal(5,2) NOT NULL,
  `reps` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `workout_history_id` (`workout_history_id`),
  KEY `exercise_id` (`exercise_id`),
  CONSTRAINT `gym_workout_sets_ibfk_1` FOREIGN KEY (`workout_history_id`) REFERENCES `gym_workout_history` (`id`) ON DELETE CASCADE,
  CONSTRAINT `gym_workout_sets_ibfk_2` FOREIGN KEY (`exercise_id`) REFERENCES `gym_exercises` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
```

Puoi utilizzare PHPMyAdmin o un altro client SQL, oppure copiare lo script `database_update.sql` nel tuo server.

### 3. Migrazione dei dati esistenti

1. Carica il file `migrate_workout_data.php` sul tuo server
2. Visita l'URL di questo script nel browser (es. `https://tuo-sito.com/migrate_workout_data.php`)
3. Controlla i log per verificare che la migrazione sia avvenuta con successo

Questo script:
- Legge tutti i record dalla tabella `gym_workout_history`
- Estrae gli esercizi dal campo JSON
- Cerca l'ID corretto di ogni esercizio nella tabella `gym_exercises`
- Inserisce i dati nella nuova tabella `gym_workout_sets`

### 4. Aggiornamento dei file del codice sorgente

Sostituisci i seguenti file:

1. `backend/models/WorkoutSet.php` (nuovo file)
2. `backend/api/workout/record_workout.php` (file modificato)
3. `backend/api/workout_history/read.php` (file modificato)
4. `src/components/RecordWorkoutDialog.js` (file modificato)

### 5. Test della nuova struttura

Dopo l'aggiornamento:

1. Prova a registrare un nuovo allenamento
2. Verifica che i dati appaiano correttamente nella pagina dei progressi
3. Controlla i log della console per verificare che gli ID degli esercizi siano corretti

## Sezione 21: XP annullabili

Aggiunge `gym_workout_rewards` e `gym_workout_exercise_rewards`: ogni allenamento salvato da ora registra
gli XP che ha dato, così cancellarlo li toglie (XP generali, XP e livello degli esercizi, volume,
achievement di sessioni, tonnellaggio e forza; il cooldown delle sessioni con XP riparte dall'ultima rimasta).

- Gli allenamenti salvati prima del rilascio non hanno righe nel registro: cancellarli **non cambia gli XP**.
  Il volume e gli achievement invece si ricalcolano dalle serie, come per gli altri.
- Un esercizio dà XP di record al massimo una volta al giorno (giorno dell'allenamento
  al salvataggio). Gli allenamenti già salvati non hanno righe, quindi il tetto vale dal primo
  salvataggio dopo il rilascio.
- Lo streak e i suoi achievement non si toccano qui: li segue la sezione 22.

## Sezione 22: streak reversibile

Aggiunge `gym_streak_weeks` (una riga per settimana chiusa, con l'obiettivo di quel momento) e la colonna
`gym_user_gamification.streak_floor_weeks`. Lo streak si ricava dalle settimane chiuse: cancellare o
spostare un allenamento può riaprire una settimana, se gli allenamenti rimasti sono meno del minore fra
l'obiettivo alla chiusura e l'obiettivo di quella settimana (−30 XP, streak ricalcolato, achievement di streak
tolti se non più raggiunti). Salvarlo in ritardo o spostarlo può chiuderne una passata (+30 XP, lo
streak si riattacca). Il cambio data è ammesso solo entro 30 giorni, sia da dove parte sia dove arriva.

- Per la ricostruzione non c'è uno script da lanciare: il primo salvataggio, cancellazione o cambio data
  di ogni utente dopo il rilascio ricostruisce il suo registro (`streak_floor_weeks` NULL → valorizzato):
  tutta la serie in corso, le settimane degli ultimi 30 giorni che raggiungono il loro obiettivo (quello che la
  settimana aveva, sezione 47) e,
  come minimo dello streak massimo, quello salvato se viene da una serie vecchia. Nessun XP cambia.
- Con il rollback del codice a una versione precedente, il codice vecchio aggiorna lo streak senza il registro,
  che resta indietro. Tornando alla versione nuova il registro **va riallineato**, così si ricostruisce da solo:
  `DELETE FROM gym_streak_weeks; UPDATE gym_user_gamification SET streak_floor_weeks = NULL;`

## Sezione 23: obiettivo settimanale scelto dall'utente

Aggiunge `gym_weekly_goal_changes`: l'utente può impostare da 1 a 7 allenamenti a settimana al posto del
default (giorni della scheda attiva, 3 senza scheda) e tornare al default. Un cambio fatto di lunedì o
martedì vale dalla settimana in corso (e chiude subito la settimana se la raggiunge già); uno fatto da
mercoledì a domenica vale dal lunedì successivo, così non si abbassa l'obiettivo solo per salvare lo streak.

- Nessuna riga = default: gli utenti esistenti non cambiano. Alzare l'obiettivo non riapre settimane già
  chiuse: una settimana chiusa si riapre solo se ne restano meno del minore fra l'obiettivo alla chiusura e
  l'obiettivo di quella settimana (sezioni 22 e 47).
- Con il rollback del codice a una versione precedente la tabella resta, inutilizzata, e l'obiettivo torna il default.

## Sezione 47: storia dell'obiettivo settimanale automatico

Aggiunge `gym_auto_goal_changes`: una riga per ogni cambio dell'obiettivo automatico (giorni della scheda attiva, 3 senza
scheda), valida dalla settimana ISO `from_yearweek`; la riga con `from_yearweek` 0 è il valore di prima del primo cambio.
Dal primo cambio di ogni utente in poi, ogni settimana si giudica con il proprio obiettivo, non con quello di oggi.

- Senza righe ogni settimana, passata o in corso, si giudica con l'obiettivo che dà la scheda attiva oggi
  (`auto_weekly_goals`, `backend/lib/weekly_stats.php`, senza storia dà `plan_weekly_goals`): è l'obiettivo con cui si
  chiude una settimana (salvataggio in ritardo, cambio data, ricostruzione del registro). Il primo cambio scrive il
  valore di prima come riga 0. Una settimana già chiusa, invece, si riapre (togliendo o spostando un allenamento) solo se
  ne restano meno del minore fra l'obiettivo alla chiusura e l'obiettivo di quella settimana: finché gli allenamenti
  rimasti raggiungono l'obiettivo con cui era stata chiusa, resta chiusa, anche se la scheda di oggi chiede di più.
- Con il rollback del codice a una versione precedente la tabella resta, inutilizzata. Se in quel periodo l'utente cambia
  scheda (giorni, scheda attiva, scheda eliminata) la storia resta indietro: tornando alla versione nuova l'obiettivo
  automatico è quello vecchio, della storia, finché un nuovo cambio non lo aggiorna. Per riallineare, tornando alla versione
  nuova, si cancella la storia solo di chi ha cambiato scheda durante il rollback: `DELETE FROM gym_auto_goal_changes WHERE
  user_id IN (...)`. Dal database si trovano gli utenti la cui ultima riga (anche se rimandata a un lunedì futuro) non è più
  l'obiettivo della scheda attiva; chi ha cambiato scheda e poi è tornato allo stesso numero non compare, e non serve:

  ```sql
  SELECT c.user_id
  FROM gym_auto_goal_changes c
  JOIN (SELECT user_id, MAX(from_yearweek) AS fy FROM gym_auto_goal_changes GROUP BY user_id) m
    ON m.user_id = c.user_id AND m.fy = c.from_yearweek
  LEFT JOIN (SELECT p.user_id, COUNT(d.id) AS days_count
             FROM gym_workout_plans p JOIN gym_workout_days d ON d.plan_id = p.id
             WHERE p.is_active = 1 GROUP BY p.user_id) a ON a.user_id = c.user_id
  WHERE c.goal <> IF(COALESCE(a.days_count, 0) > 0, LEAST(a.days_count, 7), 3);
  ```

  Per quegli utenti, senza righe, l'obiettivo automatico è quello di oggi e le settimane passate tornano giudicate con quello;
  `gym_streak_weeks` (le settimane già chiuse) non cambia. `DELETE FROM gym_auto_goal_changes;` senza condizioni fa lo stesso
  per tutti, anche per chi non ha cambiato scheda durante il rollback: la sua storia non si ricostruisce e le sue settimane
  passate tornano giudicate con l'obiettivo di oggi, il difetto che questa sezione corregge. Si usa solo se non si possono
  individuare gli utenti.

## Risoluzione dei problemi

### Se gli allenamenti esistenti non appaiono correttamente:

1. Controlla se ci sono stati errori durante la migrazione
2. Verifica che la tabella `gym_workout_sets` contenga dati
3. Usa lo script `migrate_workout_data.php` per visualizzare dettagli sul processo di migrazione

### Se i nuovi allenamenti non vengono salvati:

1. Verifica i log della console del browser
2. Controlla i log di errore del server PHP
3. Assicurati che gli ID degli esercizi che stai salvando esistano nella tabella `gym_exercises`

## Supporto

Se riscontri problemi durante l'aggiornamento, verifica i log del server e la console del browser per identificare il punto esatto dell'errore. 
