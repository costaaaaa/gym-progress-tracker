-- Gym Progress Tracker - Unified Database Schema
-- Generated: 2026-04-25

-- Database creation
CREATE DATABASE IF NOT EXISTS `gym_progress_tracker`;
USE `gym_progress_tracker`;

-- Users table
CREATE TABLE IF NOT EXISTS `gym_users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `email` varchar(100) NOT NULL,
  `email_verified_at` datetime DEFAULT NULL, -- NULL = email non confermata (blocco dal giorno 8, lib/email_verification_rules.php)
  `pending_email` varchar(100) DEFAULT NULL, -- nuovo indirizzo in attesa del codice
  `unverified_notice_stage` tinyint NOT NULL DEFAULT 0, -- avvisi di eliminazione mandati (0, 1, 2) dalla pulizia notturna
  `unverified_notice_at` datetime DEFAULT NULL,
  `birth_date` DATE DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `password_legacy` tinyint(1) NOT NULL DEFAULT 0,
  `gender` enum('M','F','O') DEFAULT NULL,
  `training_start_date` DATE DEFAULT NULL,
  `rest_timer_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `is_admin` tinyint(1) NOT NULL DEFAULT 0,
  `tier` enum('free','plus','pro') NOT NULL DEFAULT 'free', -- livello dell'account (backend/tools/tier.php)
  `tier_until` datetime DEFAULT NULL, -- UTC; NULL = senza scadenza, passata = free
  `locale` varchar(5) NOT NULL DEFAULT 'it',
  `weight_unit` enum('kg','lb') NOT NULL DEFAULT 'kg', -- come i client mostrano i pesi; i dati restano sempre in kg
  `module_body` tinyint(1) NOT NULL DEFAULT 1, -- moduli facoltativi: 0 = non attivo (solo visualizzazione, i dati restano)
  `module_recovery` tinyint(1) NOT NULL DEFAULT 1,
  `module_levels` tinyint(1) NOT NULL DEFAULT 1,
  `module_groups` tinyint(1) NOT NULL DEFAULT 1,
  `module_ai` tinyint(1) NOT NULL DEFAULT 1,
  `modules_chosen_at` datetime DEFAULT NULL, -- quando l'utente ha scelto i moduli; NULL = non ancora
  `group_show_workouts` tinyint(1) NOT NULL DEFAULT 1, -- visibilità nei gruppi: 0 = nasconde il dato e non vede quello degli altri
  `group_show_volume` tinyint(1) NOT NULL DEFAULT 1,
  `group_show_streak` tinyint(1) NOT NULL DEFAULT 1,
  `group_show_level` tinyint(1) NOT NULL DEFAULT 1,
  `home_layout` json DEFAULT NULL, -- Home: [{key, hidden, large}]; NULL = predefinito
  `module_offers_declined` json DEFAULT NULL, -- Home: chiavi dei moduli proposti e rifiutati
  `module_offer_at` datetime DEFAULT NULL, -- Home: ultima risposta a una proposta di modulo
  `focus_tool_technique` tinyint(1) NOT NULL DEFAULT 1, -- strumenti della serie del Focus: 0 = nasconde la riga della tecnica
  `focus_tool_suggested_weight` tinyint(1) NOT NULL DEFAULT 1, -- 0 = nasconde il peso suggerito
  `focus_tool_plates` tinyint(1) NOT NULL DEFAULT 1, -- 0 = nasconde i dischi
  `plate_setup` json DEFAULT NULL, -- dischi attivi e pesi dei bilancieri per unità, più i personalizzati (solo le differenze dai predefiniti); NULL = tutto predefinito
  `exercise_bars` json DEFAULT NULL, -- bilanciere scelto per esercizio: {id esercizio: chiave}
  `time_zone` varchar(64) DEFAULT NULL, -- ultimo fuso IANA visto dal dispositivo (header X-Timezone)
  `password_changed_at` datetime DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Workout plans table
CREATE TABLE IF NOT EXISTS `gym_workout_plans` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `gym_workout_plans_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Workout days table
CREATE TABLE IF NOT EXISTS `gym_workout_days` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `plan_id` int(11) NOT NULL,
  `name` varchar(100) NOT NULL,
  `day_order` int(11) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `plan_id` (`plan_id`),
  CONSTRAINT `gym_workout_days_ibfk_1` FOREIGN KEY (`plan_id`) REFERENCES `gym_workout_plans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Exercises table
CREATE TABLE IF NOT EXISTS `gym_exercises` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `name_en` varchar(100) DEFAULT NULL,
  `muscle_group` varchar(50) NOT NULL,
  `primary_muscle` varchar(20) DEFAULT NULL,
  `equipment` varchar(30) DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'approved',
  `reviewed_at` datetime DEFAULT NULL,
  `merged_into` int(11) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_created_by` (`created_by`),
  KEY `idx_merged_into` (`merged_into`),
  CONSTRAINT `fk_exercises_creator` FOREIGN KEY (`created_by`) REFERENCES `gym_users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_exercises_merged` FOREIGN KEY (`merged_into`) REFERENCES `gym_exercises` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Workout exercises table (junction table between workout_days and exercises)
CREATE TABLE IF NOT EXISTS `gym_workout_exercises` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `day_id` int(11) NOT NULL,
  `exercise_id` int(11) NOT NULL,
  `position` smallint(5) unsigned NOT NULL DEFAULT 0, -- ordine dentro il giorno, ORDER BY position, id (#77)
  `rest` int(11) NOT NULL,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `day_id` (`day_id`),
  KEY `exercise_id` (`exercise_id`),
  CONSTRAINT `gym_workout_exercises_ibfk_1` FOREIGN KEY (`day_id`) REFERENCES `gym_workout_days` (`id`) ON DELETE CASCADE,
  CONSTRAINT `gym_workout_exercises_ibfk_2` FOREIGN KEY (`exercise_id`) REFERENCES `gym_exercises` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Serie pianificate di un esercizio in scheda, riscaldamento compreso (#77): una riga per serie, con il
-- suo target di ripetizioni e la sua tecnica. Hanno sostituito `sets`, `warmup_sets`, `reps` e
-- `intensity_technique` di gym_workout_exercises (eliminate dalla migrazione 38).
CREATE TABLE IF NOT EXISTS `gym_workout_plan_sets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `workout_exercise_id` int(11) NOT NULL,
  `set_number` tinyint(3) unsigned NOT NULL, -- 1..n dentro l'esercizio: prima il riscaldamento, poi le allenanti
  `kind` enum('warmup','working') NOT NULL,
  `reps_min` tinyint(3) unsigned DEFAULT NULL, -- 1..250; con reps_max è il target (numero: min = max)
  `reps_max` tinyint(3) unsigned DEFAULT NULL,
  `to_failure` tinyint(1) NOT NULL DEFAULT 0, -- a cedimento: reps_max vuoto, reps_min facoltativo
  `intensity_technique` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `exercise_set` (`workout_exercise_id`, `set_number`),
  CONSTRAINT `gym_workout_plan_sets_ibfk_1` FOREIGN KEY (`workout_exercise_id`) REFERENCES `gym_workout_exercises` (`id`) ON DELETE CASCADE,
  CONSTRAINT `gym_workout_plan_sets_reps_range` CHECK ((`reps_min` IS NULL OR `reps_min` BETWEEN 1 AND 250) AND (`reps_max` IS NULL OR `reps_max` BETWEEN 1 AND 250) AND (`reps_min` IS NULL OR `reps_max` IS NULL OR `reps_min` <= `reps_max`)),
  CONSTRAINT `gym_workout_plan_sets_warmup_empty` CHECK (`kind` = 'working' OR (`reps_min` IS NULL AND `reps_max` IS NULL AND `to_failure` = 0 AND `intensity_technique` IS NULL)),
  CONSTRAINT `gym_workout_plan_sets_working_target` CHECK (`kind` = 'warmup' OR (`to_failure` = 1 AND `reps_max` IS NULL) OR (`to_failure` = 0 AND `reps_min` IS NOT NULL AND `reps_max` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- User body stats table
CREATE TABLE IF NOT EXISTS `gym_user_stats` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `date` date NOT NULL,
  `weight` decimal(5,2) DEFAULT NULL,
  `body_fat_percentage` decimal(5,2) DEFAULT NULL,
  `muscle_mass_percentage` decimal(5,2) DEFAULT NULL,
  `chest_size` decimal(5,2) DEFAULT NULL,
  `arm_size` decimal(5,2) DEFAULT NULL,
  `waist_size` decimal(5,2) DEFAULT NULL,
  `leg_size` decimal(5,2) DEFAULT NULL,
  -- Campi arrivati da Apple Salute / Health Connect (migrazione 14)
  `health_fields` set('weight','body_fat_percentage','waist_size') NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_date` (`user_id`, `date`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `gym_user_stats_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Workout history table
CREATE TABLE IF NOT EXISTS `gym_workout_history` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `date` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `duration_seconds` int unsigned DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `idempotency_key` varchar(64) DEFAULT NULL, -- chiave del client contro i doppi invii (NULL = app vecchie)
  `health_written_at` datetime DEFAULT NULL, -- quando il telefono l'ha scritto nell'app Salute (NULL = non è in Salute)
  `time_zone` varchar(64) NOT NULL DEFAULT 'Europe/Rome', -- fuso IANA del luogo in cui si è allenato: `date` è l'ora locale lì
  `day_id` int(11) DEFAULT NULL, -- giorno di scheda dell'allenamento; senza chiave esterna: un giorno eliminato non cancella né blocca lo storico
  PRIMARY KEY (`id`),
  KEY `idx_user_date` (`user_id`, `date`),
  UNIQUE KEY `uniq_user_idempotency` (`user_id`, `idempotency_key`),
  CONSTRAINT `gym_workout_history_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Workout sets table
CREATE TABLE IF NOT EXISTS `gym_workout_sets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `workout_history_id` int(11) NOT NULL,
  `exercise_id` int(11) NOT NULL,
  `set_number` int(11) NOT NULL,
  `weight` decimal(5,2) NOT NULL,
  `reps` varchar(50) NOT NULL,
  `intensity_technique` varchar(100) DEFAULT NULL,
  `is_warmup` tinyint(1) NOT NULL DEFAULT 0, -- serie di riscaldamento: non allenante, esclusa da volume/record (#66)
  `seconds_from_start` int(10) unsigned DEFAULT NULL, -- secondi netti dall'inizio della sessione alla conferma nel Focus; NULL se ignoto (#26)
  PRIMARY KEY (`id`),
  KEY `workout_history_id` (`workout_history_id`),
  KEY `exercise_id` (`exercise_id`),
  CONSTRAINT `gym_workout_sets_ibfk_1` FOREIGN KEY (`workout_history_id`) REFERENCES `gym_workout_history` (`id`) ON DELETE CASCADE,
  CONSTRAINT `gym_workout_sets_ibfk_2` FOREIGN KEY (`exercise_id`) REFERENCES `gym_exercises` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Gamification: streak, XP, livelli e tonnellaggio (one row per user)
CREATE TABLE IF NOT EXISTS `gym_user_gamification` (
  `user_id`               INT           NOT NULL,
  `current_streak_weeks`  INT           NOT NULL DEFAULT 0,
  `longest_streak_weeks`  INT           NOT NULL DEFAULT 0,
  `last_completed_week`   INT           NULL     DEFAULT NULL,
  `total_xp`              INT           NOT NULL DEFAULT 0,
  `level`                 INT           NOT NULL DEFAULT 1,
  `lifetime_volume_kg`    DECIMAL(12,2) NOT NULL DEFAULT 0,
  `last_xp_session_at`    DATETIME      NULL     DEFAULT NULL,
  `streak_floor_weeks`    INT           NULL     DEFAULT NULL,
  `updated_at`            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_gamification_user`
    FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gamification: progressione XP per esercizio (one row per user+exercise)
CREATE TABLE IF NOT EXISTS `gym_exercise_gamification` (
  `user_id`     INT NOT NULL,
  `exercise_id` INT NOT NULL,
  `xp`          INT NOT NULL DEFAULT 0,
  `level`       INT NOT NULL DEFAULT 1,
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `exercise_id`),
  CONSTRAINT `fk_exgam_user`     FOREIGN KEY (`user_id`)     REFERENCES `gym_users`(`id`)      ON DELETE CASCADE,
  CONSTRAINT `fk_exgam_exercise` FOREIGN KEY (`exercise_id`) REFERENCES `gym_exercises`(`id`)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gamification: achievement sbloccati (UNIQUE garantisce no-doppio)
CREATE TABLE IF NOT EXISTS `gym_achievements` (
  `id`              INT          NOT NULL AUTO_INCREMENT,
  `user_id`         INT          NOT NULL,
  `achievement_key` VARCHAR(50)  NOT NULL,
  `unlocked_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_achievement` (`user_id`, `achievement_key`),
  CONSTRAINT `fk_ach_user` FOREIGN KEY (`user_id`) REFERENCES `gym_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gamification: cosa ha dato ogni allenamento (XP generali, XP per esercizio), per poterlo togliere
-- se l'allenamento si cancella. xp_general = sessione + PR generale, senza il bonus streak;
-- day = giorno dell'allenamento al salvataggio (i record danno XP una volta per esercizio al giorno).
CREATE TABLE IF NOT EXISTS `gym_workout_rewards` (
  `workout_id`  INT        NOT NULL,
  `user_id`     INT        NOT NULL,
  `xp_general`  INT        NOT NULL DEFAULT 0,
  `xp_session`  TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`workout_id`),
  KEY `idx_rewards_user` (`user_id`, `xp_session`),
  CONSTRAINT `fk_wrewards_workout` FOREIGN KEY (`workout_id`) REFERENCES `gym_workout_history`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `gym_workout_exercise_rewards` (
  `workout_id`  INT        NOT NULL,
  `exercise_id` INT        NOT NULL,
  `user_id`     INT        NOT NULL,
  `xp`          INT        NOT NULL DEFAULT 0,
  `is_pr`       TINYINT(1) NOT NULL DEFAULT 0,
  `day`         DATE       NOT NULL,
  PRIMARY KEY (`workout_id`, `exercise_id`),
  KEY `idx_exrewards_pr` (`user_id`, `exercise_id`, `day`, `is_pr`),
  CONSTRAINT `fk_exrewards_workout`  FOREIGN KEY (`workout_id`)  REFERENCES `gym_workout_history`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_exrewards_exercise` FOREIGN KEY (`exercise_id`) REFERENCES `gym_exercises`(`id`)       ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Settimane chiuse dello streak (una riga per settimana che ha dato il bonus): lo streak si ricava da qui
CREATE TABLE IF NOT EXISTS `gym_streak_weeks` (
  `user_id`  INT NOT NULL,
  `yearweek` INT NOT NULL,
  `goal`     INT NOT NULL,
  PRIMARY KEY (`user_id`, `yearweek`),
  CONSTRAINT `fk_streak_weeks_user` FOREIGN KEY (`user_id`) REFERENCES `gym_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Obiettivo settimanale scelto dall'utente: un cambio vale dalla settimana ISO from_yearweek (goal NULL = default)
CREATE TABLE IF NOT EXISTS `gym_weekly_goal_changes` (
  `user_id`       INT NOT NULL,
  `from_yearweek` INT NOT NULL,
  `goal`          TINYINT NULL DEFAULT NULL,
  PRIMARY KEY (`user_id`, `from_yearweek`),
  CONSTRAINT `fk_weekly_goal_user` FOREIGN KEY (`user_id`) REFERENCES `gym_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Storia dell'obiettivo settimanale automatico (giorni della scheda attiva): un valore vale dalla settimana ISO from_yearweek
-- (from_yearweek 0 = il valore di prima del primo cambio registrato); nessuna riga = vale quello di oggi
CREATE TABLE IF NOT EXISTS `gym_auto_goal_changes` (
  `user_id`       INT NOT NULL,
  `from_yearweek` INT NOT NULL,
  `goal`          TINYINT NOT NULL,
  PRIMARY KEY (`user_id`, `from_yearweek`),
  CONSTRAINT `fk_auto_goal_user` FOREIGN KEY (`user_id`) REFERENCES `gym_users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Rate limiting per gli endpoint di autenticazione (login/register)
CREATE TABLE IF NOT EXISTS `gym_rate_limits` (
  `rate_key` varchar(191) NOT NULL,
  `attempts` int(10) unsigned NOT NULL DEFAULT 0,
  `expires_at` datetime NOT NULL,
  PRIMARY KEY (`rate_key`),
  KEY `idx_expires_at` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Token Bearer per client mobile (React Native), autenticazione additiva rispetto alla sessione web
CREATE TABLE IF NOT EXISTS `gym_api_tokens` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `device_info` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `revoked_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_token_hash` (`token_hash`),
  KEY `idx_user_id` (`user_id`),
  CONSTRAINT `gym_api_tokens_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Token per il recupero password (salvato solo l'hash SHA-256, monouso, scadenza breve)
CREATE TABLE IF NOT EXISTS `gym_password_resets` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reset_token_hash` (`token_hash`),
  KEY `idx_reset_user_id` (`user_id`),
  CONSTRAINT `gym_password_resets_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Codici a 6 cifre per confermare l'email (salvato solo sha256("<id utente>:<codice>"), valgono 30 minuti)
CREATE TABLE IF NOT EXISTS `gym_email_codes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `email` varchar(100) NOT NULL, -- indirizzo a cui il codice è stato spedito
  `code_hash` char(64) NOT NULL,
  `attempts` tinyint NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_email_code_user` (`user_id`, `created_at`),
  CONSTRAINT `gym_email_codes_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Codici di registrazione (livello Plus o Pro dato alla conferma dell'email) e loro usi
CREATE TABLE IF NOT EXISTS `gym_signup_codes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `code` varchar(40) NOT NULL,                 -- testo normalizzato: maiuscole, A-Z, cifre e trattino
  `tier` enum('plus','pro') NOT NULL,
  `duration_days` int(11) DEFAULT NULL,        -- giorni di livello dalla conferma dell'email; NULL = per sempre
  `max_uses` int(11) NOT NULL,
  `expires_at` datetime DEFAULT NULL,          -- UTC, primo istante in cui il codice non si usa più; NULL = non scade
  `enabled` tinyint(1) NOT NULL DEFAULT 1,
  `assignee` varchar(100) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_signup_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `gym_signup_code_uses` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `code_id` int(11) NOT NULL,
  `user_id` int(11) DEFAULT NULL,              -- NULL dopo l'eliminazione dell'account
  `status` enum('pending','applied','missed') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `applied_at` datetime DEFAULT NULL,          -- istante della conferma dell'email
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_signup_use_user` (`user_id`),
  KEY `idx_signup_use_code` (`code_id`, `status`),
  CONSTRAINT `gym_signup_code_uses_ibfk_1` FOREIGN KEY (`code_id`) REFERENCES `gym_signup_codes` (`id`),
  CONSTRAINT `gym_signup_code_uses_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Insert default exercises
INSERT INTO `gym_exercises` (`name`, `name_en`, `muscle_group`, `primary_muscle`, `equipment`) VALUES
('Panca Piana (Bilanciere)', 'Barbell Bench Press', 'petto', 'petto', 'bilanciere'),
('Panca Piana (Manubri)', 'Dumbbell Bench Press', 'petto', 'petto', 'manubri'),
('Panca Inclinata (Bilanciere)', 'Incline Barbell Bench Press', 'petto', 'petto', 'bilanciere'),
('Panca Inclinata (Manubri)', 'Incline Dumbbell Bench Press', 'petto', 'petto', 'manubri'),
('Panca Inclinata (Multipower)', 'Incline Smith Machine Bench Press', 'petto', 'petto', 'multipower'),
('Panca Declinata (Bilanciere)', 'Decline Barbell Bench Press', 'petto', 'petto', 'bilanciere'),
('Panca Declinata (Manubri)', 'Decline Dumbbell Bench Press', 'petto', 'petto', 'manubri'),
('Chest Press', 'Machine Chest Press', 'petto', 'petto', 'macchina'),
('Chest Fly (Macchina)', 'Pec Deck Fly', 'petto', 'petto', 'macchina'),
('Croci Panca Piana (Manubri)', 'Dumbbell Fly', 'petto', 'petto', 'manubri'),
('Croci Panca Inclinata (Manubri)', 'Incline Dumbbell Fly', 'petto', 'petto', 'manubri'),
('Croci ai Cavi', 'Cable Crossover', 'petto', 'petto', 'cavi'),
('Croci Panca Piana (Cavi)', 'Flat Bench Cable Fly', 'petto', 'petto', 'cavi'),
('Croci Panca Inclinata (Cavi)', 'Incline Cable Fly', 'petto', 'petto', 'cavi'),
('Croci ai Cavi Alti a 90', 'High Cable Fly', 'petto', 'petto', 'cavi'),
('Flessioni', 'Push-up', 'petto', 'petto', 'corpo_libero'),
('Pullover (Manubrio)', 'Dumbbell Pullover', 'petto', 'petto', 'manubri'),
('Trazioni', 'Pull-up', 'schiena', 'schiena', 'corpo_libero'),
('Lat Machine', 'Lat Pulldown', 'schiena', 'schiena', 'macchina'),
('Lat Machine Divergente', 'Diverging Lat Pulldown', 'schiena', 'schiena', 'macchina'),
('Trazy Bar', 'Neutral-Grip Lat Pulldown', 'schiena', 'schiena', 'macchina'),
('Pull Down', 'Straight-Arm Pulldown', 'schiena', 'schiena', 'cavi'),
('Pulley', 'Seated Cable Row', 'schiena', 'schiena', 'cavi'),
('Pulley Alto', 'High Cable Row', 'schiena', 'schiena', 'cavi'),
('Pulley Braccio Singolo', 'Single-Arm Cable Row', 'schiena', 'schiena', 'cavi'),
('Rowing', 'Machine Row', 'schiena', 'schiena', 'macchina'),
('Rowing Braccio Singolo', 'Single-Arm Machine Row', 'schiena', 'schiena', 'macchina'),
('Rematore (Bilanciere)', 'Barbell Bent-Over Row', 'schiena', 'schiena', 'bilanciere'),
('Rematore Presa Inversa (Bilanciere)', 'Reverse-Grip Barbell Row', 'schiena', 'schiena', 'bilanciere'),
('Rematore (Manubrio)', 'One-Arm Dumbbell Row', 'schiena', 'schiena', 'manubri'),
('Rematore (Multipower)', 'Smith Machine Row', 'schiena', 'schiena', 'multipower'),
('Rematore Presa Inversa (Multipower)', 'Reverse-Grip Smith Machine Row', 'schiena', 'schiena', 'multipower'),
('T. Bar (Bilanciere)', 'T-Bar Row', 'schiena', 'schiena', 'bilanciere'),
('T. Bar (Macchina)', 'Machine T-Bar Row', 'schiena', 'schiena', 'macchina'),
('Face Pull', 'Face Pull', 'schiena', 'schiena', 'cavi'),
('Scrollate (Bilanciere)', 'Barbell Shrug', 'schiena', 'schiena', 'bilanciere'),
('Scrollate (Manubri)', 'Dumbbell Shrug', 'schiena', 'schiena', 'manubri'),
('Lento Avanti (Bilanciere)', 'Barbell Overhead Press', 'spalle', 'spalle', 'bilanciere'),
('Lento Avanti (Manubri)', 'Dumbbell Shoulder Press', 'spalle', 'spalle', 'manubri'),
('Shoulder Press (Macchina)', 'Machine Shoulder Press', 'spalle', 'spalle', 'macchina'),
('Lento Dietro', 'Behind-the-Neck Press', 'spalle', 'spalle', 'bilanciere'),
('Arnold Press', 'Arnold Press', 'spalle', 'spalle', 'manubri'),
('Alzate Laterali', 'Dumbbell Lateral Raise', 'spalle', 'spalle', 'manubri'),
('Alzate Frontali (Bilanciere)', 'Barbell Front Raise', 'spalle', 'spalle', 'bilanciere'),
('Alzate Frontali (Manubri)', 'Dumbbell Front Raise', 'spalle', 'spalle', 'manubri'),
('Alzate Posteriori (Manubri)', 'Bent-Over Dumbbell Rear Delt Raise', 'spalle', 'spalle', 'manubri'),
('Alzate Posteriori (Cavi)', 'Cable Rear Delt Fly', 'spalle', 'spalle', 'cavi'),
('Rowing Gomiti Alti (Macchina)', 'Machine Upright Row', 'spalle', 'spalle', 'macchina'),
('Rowing Gomiti Alti (Manubri)', 'Dumbbell Upright Row', 'spalle', 'spalle', 'manubri'),
('Rowing Gomiti Alti (Cavi)', 'Cable Upright Row', 'spalle', 'spalle', 'cavi'),
('Curl (Bilanciere)', 'Barbell Curl', 'bicipiti', 'bicipiti', 'bilanciere'),
('Curl (Bilanciere EZ)', 'EZ-Bar Curl', 'bicipiti', 'bicipiti', 'bilanciere'),
('Curl (Manubri)', 'Dumbbell Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Curl Alternato (Manubri)', 'Alternating Dumbbell Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Curl a Martello', 'Hammer Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Curl Concentrato', 'Concentration Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Curl Panca 45 (Manubri)', 'Incline Dumbbell Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Curl Cavo Basso', 'Low Cable Curl', 'bicipiti', 'bicipiti', 'cavi'),
('Curl Cavo Alto', 'High Cable Curl', 'bicipiti', 'bicipiti', 'cavi'),
('Panca Scott (Bilanciere EZ)', 'EZ-Bar Preacher Curl', 'bicipiti', 'bicipiti', 'bilanciere'),
('Panca Scott (Manubri)', 'Dumbbell Preacher Curl', 'bicipiti', 'bicipiti', 'manubri'),
('Panca Scott (Macchina)', 'Machine Preacher Curl', 'bicipiti', 'bicipiti', 'macchina'),
('Drag Curl', 'Drag Curl', 'bicipiti', 'bicipiti', 'bilanciere'),
('Zottman Curl', 'Zottman Curl', 'bicipiti', 'bicipiti', 'manubri'),
('French Press (Manubrio)', 'Overhead Dumbbell Triceps Extension', 'tricipiti', 'tricipiti', 'manubri'),
('French Press (Manubri)', 'Lying Dumbbell Triceps Extension', 'tricipiti', 'tricipiti', 'manubri'),
('French Press Panca Piana (Bilanciere)', 'Lying Barbell Triceps Extension', 'tricipiti', 'tricipiti', 'bilanciere'),
('French Press Panca Inclinata (Bilanciere)', 'Incline Barbell Triceps Extension', 'tricipiti', 'tricipiti', 'bilanciere'),
('Overhead Extension (Cavi)', 'Cable Overhead Triceps Extension', 'tricipiti', 'tricipiti', 'cavi'),
('Push Down Corda', 'Rope Pushdown', 'tricipiti', 'tricipiti', 'cavi'),
('Push Down Sbarra', 'Bar Pushdown', 'tricipiti', 'tricipiti', 'cavi'),
('Push Down Presa Inversa', 'Reverse-Grip Pushdown', 'tricipiti', 'tricipiti', 'cavi'),
('Kick Back', 'Triceps Kickback', 'tricipiti', 'tricipiti', 'manubri'),
('Panca Piana Presa Stretta (Bilanciere)', 'Close-Grip Bench Press', 'tricipiti', 'tricipiti', 'bilanciere'),
('Dips', 'Dips', 'tricipiti', 'tricipiti', 'corpo_libero'),
('Dip alla Panca', 'Bench Dip', 'tricipiti', 'tricipiti', 'corpo_libero'),
('Squat (Bilanciere)', 'Barbell Back Squat', 'gambe', 'quadricipiti', 'bilanciere'),
('Box Squat', 'Box Squat', 'gambe', 'quadricipiti', 'bilanciere'),
('Goblet Squat', 'Goblet Squat', 'gambe', 'quadricipiti', 'manubri'),
('Sumo Squat', 'Dumbbell Sumo Squat', 'gambe', 'glutei', 'manubri'),
('Bulgarian Split Squat', 'Bulgarian Split Squat', 'gambe', 'quadricipiti', 'manubri'),
('Affondi', 'Dumbbell Lunge', 'gambe', 'quadricipiti', 'manubri'),
('Hack Squat 45', 'Hack Squat', 'gambe', 'quadricipiti', 'macchina'),
('Leg Press 45', '45-Degree Leg Press', 'gambe', 'quadricipiti', 'macchina'),
('Pendulum Squat', 'Pendulum Squat', 'gambe', 'quadricipiti', 'macchina'),
('Adductor Machine', 'Hip Adduction Machine', 'gambe', 'adduttori', 'macchina'),
('Stacco da Terra (Bilanciere)', 'Barbell Deadlift', 'gambe', 'glutei', 'bilanciere'),
('Stacco da Terra (Manubri)', 'Dumbbell Deadlift', 'gambe', 'glutei', 'manubri'),
('Leg Extension', 'Leg Extension', 'quadricipiti', 'quadricipiti', 'macchina'),
('Leg Extension Gamba Singola', 'Single-Leg Extension', 'quadricipiti', 'quadricipiti', 'macchina'),
('Sissy Squat', 'Sissy Squat', 'quadricipiti', 'quadricipiti', 'corpo_libero'),
('Leg Curl Sdraiato', 'Lying Leg Curl', 'femorali', 'femorali', 'macchina'),
('Leg Curl Seduto', 'Seated Leg Curl', 'femorali', 'femorali', 'macchina'),
('Leg Curl In Piedi', 'Standing Leg Curl', 'femorali', 'femorali', 'macchina'),
('Nordic Curl', 'Nordic Hamstring Curl', 'femorali', 'femorali', 'corpo_libero'),
('Stacco Rumeno', 'Romanian Deadlift', 'femorali', 'femorali', 'bilanciere'),
('Good Morning', 'Good Morning', 'femorali', 'femorali', 'bilanciere'),
('Iperextension', 'Hyperextension', 'femorali', 'femorali', 'macchina'),
('Hip Thrust (Bilanciere)', 'Barbell Hip Thrust', 'glutei', 'glutei', 'bilanciere'),
('Hip Thrust (Macchina)', 'Machine Hip Thrust', 'glutei', 'glutei', 'macchina'),
('Glute Bridge', 'Glute Bridge', 'glutei', 'glutei', 'corpo_libero'),
('Glute Kickback (Macchina)', 'Machine Glute Kickback', 'glutei', 'glutei', 'macchina'),
('Glute Kickback (Cavi)', 'Cable Glute Kickback', 'glutei', 'glutei', 'cavi'),
('Cable Pull Through', 'Cable Pull-Through', 'glutei', 'glutei', 'cavi'),
('Abductor Machine', 'Hip Abduction Machine', 'glutei', 'abduttori', 'macchina'),
('Calf in Piedi', 'Standing Calf Raise', 'polpacci', 'polpacci', 'macchina'),
('Calf Seduto', 'Seated Calf Raise', 'polpacci', 'polpacci', 'macchina'),
('Calf alla Leg Press', 'Leg Press Calf Raise', 'polpacci', 'polpacci', 'macchina'),
('Calf (Manubrio)', 'Dumbbell Calf Raise', 'polpacci', 'polpacci', 'manubri'),
('Calf su Gradino', 'Step Calf Raise', 'polpacci', 'polpacci', 'corpo_libero'),
('Donkey Calf Raise', 'Donkey Calf Raise', 'polpacci', 'polpacci', 'macchina'),
('Crunch', 'Crunch', 'addominali', 'addome', 'corpo_libero'),
('Crunch Cavo Alto', 'Cable Crunch', 'addominali', 'addome', 'cavi'),
('Crunch Inverso Sdraiato', 'Lying Reverse Crunch', 'addominali', 'addome', 'corpo_libero'),
('Crunch Inverso Parallele', 'Vertical Knee Raise', 'addominali', 'addome', 'corpo_libero'),
('Bicycle Crunch', 'Bicycle Crunch', 'addominali', 'addome', 'corpo_libero'),
('Sit-up', 'Sit-up', 'addominali', 'addome', 'corpo_libero'),
('Leg Raise', 'Lying Leg Raise', 'addominali', 'addome', 'corpo_libero'),
('Hanging Leg Raise', 'Hanging Leg Raise', 'addominali', 'addome', 'corpo_libero'),
('Dragon Flag', 'Dragon Flag', 'addominali', 'addome', 'corpo_libero'),
('Ab Wheel', 'Ab Wheel Rollout', 'addominali', 'addome', 'corpo_libero'),
('Russian Twist', 'Russian Twist', 'addominali', 'addome', 'corpo_libero'),
('Mountain Climber', 'Mountain Climber', 'addominali', 'addome', 'corpo_libero'),
('Plank', 'Plank', 'addominali', 'addome', 'corpo_libero'),
('Side Plank', 'Side Plank', 'addominali', 'addome', 'corpo_libero');

-- Consents table (termini, dati sulla salute, ...)
CREATE TABLE IF NOT EXISTS `gym_consents` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `purpose` varchar(30) NOT NULL,
  `version` varchar(20) NOT NULL,
  `granted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `revoked_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_consent_user_purpose` (`user_id`, `purpose`),
  CONSTRAINT `gym_consents_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gruppi (amici, palestra) con codice invito e classifica settimanale
CREATE TABLE IF NOT EXISTS `gym_groups` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(60) NOT NULL,
  `type` enum('friends','gym','coaching') NOT NULL DEFAULT 'friends',
  `owner_user_id` int(11) NOT NULL,
  `invite_code` char(10) NOT NULL,
  `invite_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `max_members` smallint(6) NOT NULL DEFAULT 50,
  `admin_renames` tinyint unsigned NOT NULL DEFAULT 0,
  `admin_renamed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_invite_code` (`invite_code`),
  KEY `idx_owner` (`owner_user_id`),
  CONSTRAINT `fk_groups_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `gym_group_members` (
  `group_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `role` enum('owner','admin','coach','member') NOT NULL DEFAULT 'member',
  `share_level` enum('summary','activity','full') NOT NULL DEFAULT 'summary',
  `share_consent_at` datetime NOT NULL,
  `joined_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`group_id`, `user_id`),
  KEY `idx_user` (`user_id`),
  CONSTRAINT `fk_gm_group` FOREIGN KEY (`group_id`) REFERENCES `gym_groups` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_gm_user` FOREIGN KEY (`user_id`) REFERENCES `gym_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Segnalazioni dei contenuti nei gruppi (DSA art. 16): restano anche se gruppo o account spariscono
CREATE TABLE IF NOT EXISTS `gym_reports` (
  `id`               INT NOT NULL AUTO_INCREMENT,
  `reporter_user_id` INT NULL DEFAULT NULL,
  `group_id`         INT NULL DEFAULT NULL,
  `target`           ENUM('group_name','member') NOT NULL,
  `target_user_id`   INT NULL DEFAULT NULL,
  `target_label`     VARCHAR(60) NOT NULL,
  `reason`           VARCHAR(1000) NOT NULL,
  `status`           ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
  `decision_note`    VARCHAR(500) NULL DEFAULT NULL,
  `decided_at`       DATETIME NULL DEFAULT NULL,
  `created_at`       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status_created` (`status`, `created_at`),
  CONSTRAINT `fk_reports_reporter` FOREIGN KEY (`reporter_user_id`) REFERENCES `gym_users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_reports_group` FOREIGN KEY (`group_id`) REFERENCES `gym_groups`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_reports_target_user` FOREIGN KEY (`target_user_id`) REFERENCES `gym_users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
