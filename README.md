# LiftIndex

[🇮🇹 Versione Italiana](#-italiano) | [🇬🇧 English Version](#liftindex)

# 🇬🇧 English

## Description

LiftIndex (repository `gym-progress-tracker`) is a web application for people who want to track their gym workouts in a simple and flexible way, with plenty of detail.

With it you can:

* Create and manage workout plans (Free allows 2 workout plans, 4 days per plan and 10 personal exercises; Plus and Pro allow 50, 14 and 30; above the limits of its tier a workout plan becomes read-only, never deleted);
* Use Focus Mode for an immersive, real-time workout with built-in rest timers;
* Add exercises and training sessions to the active plan;
* View detailed statistics on the progress of exercises over time;
* Calculate metrics such as:

  * Total volume
  * Total repetitions
  * Volume per set
  * Volume per repetition
  * Estimated 1RM and personal records (PR) for each exercise;
* Explore your data with interactive charts;
* Train together with friends in groups and share your workout as an image.

## Key features

* Multi-plan management
* Focus Mode: immersive interface for real-time workout tracking with rest timers and haptic feedback
* Flexible sessions: "last time" sets with their intensity techniques, skip a single set, warm-up sets from the plan (with "Skip warm-up"); (Premium) swap or add an exercise mid-workout (this session only)
* Autosave: local persistence to prevent data loss in Focus Mode
* Workout duration: saved with each session
* Advanced Dashboard: hub-based interface with interactive charts (Workout Progress & Body Stats)
* Global Stats: track workout frequency (weekly) and total volume (monthly)
* History: browse past workouts by month; edit the date or delete a session
* Body Stats: track body measurements, circumferences, and visualize progress
* Gamification: XP points, athlete levels, per-exercise mastery, weekly streaks, and unlockable achievements
* Groups: create a group for friends or your gym, invite people with a code or link, and compete on a weekly leaderboard
* Share card: turn a workout into an image, with templates and your own photo (move and zoom it)
* Personal exercises: can't find an exercise? Create it; the app suggests similar names ("Did you mean…") to avoid duplicates. A personal exercise is visible only to you until an admin approves it for everyone
* Admin page (`/admin`): moderation queue for personal exercises. Admins are granted from the command line only (`backend/tools/admin.php`)
* Muscle Recovery Visualizer: anatomical map showing muscle fatigue and recovery state
* Apple Health & Health Connect *(mobile app)*: two-way sync of weight, body fat and waist; Focus Mode workouts are saved to Health. On the web, Body Stats links to the app
* Add and edit exercises with intensity techniques (Drop sets, Rest-pause, Super sets)
* Smart Progress: overview of all your exercises grouped by muscle, with estimated 1RM, trend, personal records and favorites; tap an exercise for its detailed chart and history
* Active workout plan selection
* Secure authentication: session-based login (the session cookie lasts 30 days with "Stay signed in", otherwise until the browser closes) with server-side bcrypt password hashing, a single password policy, rate limiting and password recovery by email
* Privacy by design: informed consents (terms, health data), privacy policy and terms pages, full data export, account deletion, periodic purge of data that is no longer needed
* Mobile-ready API: the same PHP backend also serves a native mobile client via Bearer tokens
* Blog: server-rendered PHP blog engine (Markdown articles, SEO meta and JSON-LD)
* Dark & Light Mode: custom theme with persistent appearance toggle

## Technologies used

* React (v18) with Vite
* Material UI (MUI) for the user interface
* Recharts for data visualization
* PHP (PDO REST API architecture)
* MySQL for data storage
* ESLint for frontend linting
* Umami (self-hosted, cookieless) for privacy-friendly analytics, only when configured

## Security

* Passwords are hashed server-side with bcrypt (`password_hash` / `password_verify`); the plaintext is sent only over HTTPS and is never stored.
* The migration is transparent: accounts created with older hashes are automatically re-hashed to bcrypt on their next successful login (`backend/tools/wrap_legacy_hashes.php` wraps the old hashes in one go).
* The web app uses PHP sessions; every request uses `credentials: 'include'`. The session is created at login only (no cookie, no session file for anonymous visits); the "Stay signed in for 30 days" checkbox makes the cookie last 30 days, otherwise it ends with the browser. The login, and any write made with an existing web session, get 403 when the request comes from an `Origin` that is not allowed.
* The mobile client uses Bearer tokens (`backend/api/user/mobile_login.php` and `mobile_logout.php`): only the SHA-256 hash of the token is stored, with a 30-day sliding expiration.
* Rate limiting on authentication, password recovery, group, exercise-creation and similar-exercise suggestion endpoints mitigates abuse.
* Data retention: `backend/tools/purge.php` (run daily from cron) deletes expired tokens, used or expired reset links, expired email-confirmation codes and expired rate-limit counters. It also handles accounts that never confirmed their email: a notice at day 30 and another at day 35 after sign-up, deletion on the first run after 37 days (and at least 47 hours after the second notice); admins are never deleted. One step per account per night. It exits with status 1 if any account failed (a notice that could not be sent, a deletion that failed), so the cron log shows it. Deleting an account (by the user or by this purge) keeps only the applied uses of a sign-up code, with `user_id` NULL, because they count the code's places; pending and missed uses are deleted with the account.

## Try it out

You can try the app at [LiftIndex](https://liftindex.app/).

## Local installation (optional)

### Requirements

* Node.js and npm
* PHP 7.4+ and MySQL (e.g., via XAMPP, MAMP)

### Installation guide

1. Clone the repository:

   ```bash
   git clone https://github.com/costaaaaa/gym-progress-tracker.git
   cd gym-progress-tracker
   ```
2. Install frontend dependencies and build:

   ```bash
   npm install
   npm run build
   ```
3. Import the MySQL database: see [Database setup & updates](#database-setup--updates) below.
4. Configure database access in the `backend/config/database.php` file (copy from `backend/config/database.php.example`).
5. Launch a local server (e.g., with XAMPP) and make sure the PHP files are correctly served. In development Vite forwards `/backend/` to `http://localhost/gym-progress-tracker/backend/` (proxy in `vite.config.js`), so the repository folder must be reachable at that path; for a backend elsewhere set `BACKEND_URL` (e.g. `BACKEND_URL=http://localhost:8080/backend/ npm run dev`).
6. Start the React app (Vite on port 3000):
   ```bash
   npm start
   ```
7. Optional: check the code with `npm run lint`, and the translations with `npm run i18n:check` (keys present in `it.json` and `en.json`, matching `{{variables}}` and tags, keys used in the code that exist).

### Server environment variables (optional)

| Variable | Purpose |
|---|---|
| `CORS_ALLOWED_ORIGINS` | Allowed origins, comma-separated (default: localhost:3000 and the production domain). Writes made with the web session from any other origin get 403, so with `vite --host` from a LAN IP add that origin (e.g. `http://192.168.1.20:3000`) |
| `APP_PUBLIC_URL` | Public URL of the app, used in the links sent by email |
| `MAIL_DRIVER` | `log` (default, development only: writes the email to the PHP error log, sends nothing), `mail` (PHP `mail()`, i.e. the server's sendmail) or `brevo` (Brevo transactional API, needs `MAIL_API_KEY`) |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Sender of the emails (name defaults to "LiftIndex") |
| `MAIL_LOG_FULL` | With the `log` driver, set to `1` to see the full reset link in development |
| `RL_*`, `RATE_LIMITER_DRIVER` | Rate limiting thresholds and driver |
| `LEGACY_STATS_PURGE_FROM` | Optional date (`YYYY-MM-DD`) from which `purge.php` removes body measurements entered before the health-data consent existed; off unless set |

Frontend build variables (Vite, read at build time): `VITE_UMAMI_SRC` and `VITE_UMAMI_WEBSITE_ID` load the Umami analytics script; if either is empty, no script is loaded.

### Command-line tools

Under `backend/tools/` (CLI only, they answer 404 over HTTP): `admin.php list|grant|revoke <user>` manages admins, `tier.php show|set <user> ...` shows or sets the account level (free, plus, pro) with an optional last valid day (admins can also do it from the "User level" section of `/admin`), `purge.php [--dry-run]` removes data that is no longer needed, `wrap_legacy_hashes.php [--dry-run]` wraps old password hashes in bcrypt.

### Tests

`tests/*.sh` are integration checks (access rules for personal exercises and groups, and the Apple Health / Health Connect sync rules) run against a live instance, for example `tests/groups_access.sh http://localhost/gym-progress-tracker/backend/`. They register throwaway accounts and delete them at the end: run them on a local or test instance, **never on a production one**.

`sostituisci_allenamento.sh <url>` checks the optional `replaces_workout_id` field of `workout/record_workout.php`: the request deletes the old workout (taking back what it had given: XP, levels, volume, rewards, as `workout_history/delete.php` does) and saves the new one in a single transaction, so the totals in the response are those of the new workout alone. An id that does not exist or belongs to another user deletes nothing (the new workout is saved all the same, `replaced_workout_id` is `null` in both cases); a resend with the same `idempotency_key` answers "already saved" before looking at the field; an invalid id is a 400. It registers throwaway accounts (never run it in production).

Some tests are different and need no live instance:

* The ones with a `tests/*_test.php` next to them (`achievement_labels`, `admin_notify`, `blog_calculator`, `blog_mcp`, `blog_plans`, `client_ip`, `client_time`, `gamification_rules`, `muscle_rules`, `recovery_rules`, `signup_code_rules`, `tier_limits`, `tier_rules`, `units`, `validation_limits`, `web_session`, `weekly_sets`) run that file with the PHP of the web image, in Docker, and need no live instance or database.
* `forgot_parallel.sh` needs no live instance or database either: it starts a throwaway MySQL and the backend in Docker by itself.
* `workout_plan_active.sh` is a model-level check of plan activation, with its own `_test.php`. It needs neither a live instance nor a database either.
* `delete_cascade.sh` starts its own throwaway MySQL and checks that deleting a plan or an account leaves no orphan rows.
* `delete_account.sh` starts its own throwaway MySQL and the backend and checks that deleting an account (`user/delete.php`) tells a wrong password from a database error. Wrong password: 400 "Password non corretta" and one more attempt in the password counter. Right password but the DELETE fails (a trigger on the test database): 500 with the server's error text, counter unchanged, account and data still there; with the trigger dropped, the same request deletes the account. It also calls `User::deleteAccount()` on a missing id and on a user that does not exist: both throw instead of returning false. The test accounts are written straight into the database.
* `delete_locks.sh` starts its own throwaway MySQL and the backend (4 PHP processes) and checks that deleting an account (`user/delete.php`), deleting a plan (`workout/delete_plan.php`) and an admin renaming a reported user or group (`admin/reports.php`, `rename_user` and `rename_group`) take the locks in the same order as the other writers (the user, then the plans, then the days; for a rename, the user or the group before the report), so concurrent requests queue up instead of failing with the 1213 deadlock (500 or 503). Ten cases with two connections: a test connection holds the first operation open, with the same statements in the same order as the correct code, while the real endpoint does the second (deleting the same plan twice, deleting a day and the account, the account against activating a plan, adding days, deleting a plan or a day, activating a plan against deleting the account or a plan, an admin renaming a reported user against that user deleting the account, and an admin renaming a reported group against its owner deleting the account); then the two renames without concurrency (user: done, already closed, name taken, user already deleted; group: done, group already deleted); then four `delete_plan.php` requests at the same time on one plan, three times over, and, six times over, a rename and the account deletion as two real requests started together (usually the rename finishes first, sometimes it finds the account already deleted: this case does not reliably prove the concurrency, it only checks that the two end in a consistent state). The answers of the endpoints are the same as before, except the renames that find the account or the group just deleted: they answer 409 `user_gone` or `group_gone` where they used to fail with the deadlock (500). The server log has no deadlock. It registers no account: the test accounts are written straight into the database.
* `schema_avanzi.sh` starts its own throwaway MySQL and the backend, calls the real endpoints and checks that saving, history, date change, delete and export work with `gym_workout_history.exercises` optional and again after migration 38, which drops the unused columns and the `gym_progress` table, and that the other data is left untouched.
* `plan_consistency.sh` has the same setup, calls the plan endpoints and checks that `create_days.php` saves all the days or none when one insert fails midway, that creating a plan with `is_active` leaves only one active plan, and that `update_plan.php` without `is_active` leaves the plan's state as it was.
* `create_plan_days.sh` starts its own throwaway MySQL and the backend and checks the optional `days` field of `create_plan.php` (an array of `{ "name": "…" }`): the plan and its days are created in one transaction, all or nothing (an error halfway leaves no plan), the plan and days limits of the tier are checked before anything is created (409 `too_many_plans` / `too_many_days`), a malformed `days` is a 400, the first plan is still the only active one, and without `days` the request and the response are the same as before. `create_days.php` stays for the clients that still use the two requests.
* `add_day.sh` starts its own throwaway MySQL and the backend (4 PHP processes) and checks `create_days.php` on a plan that already has days: the new days go after the last one (also after a deletion, and with requests at the same time, because the plan is locked), the names are checked as in `create_plan.php` (a missing, non-text or empty name is a 400 and nothing is created), the tier limit is counted under the same lock (409 `too_many_days`), read-only plans stay a 409 and another user's plan a 404. The optional `keep_weekly_goal: true` leaves the automatic weekly goal as it was when the new days would change it (active plan, no chosen goal in force; written from the current week whatever the day, in the four time zones; a change already set for next Monday stays), and the response has `weekly_goal`. The automatic goal stops at 7 days, and `read_plans.php` and `export.php` order the days by `id` too.
* `auto_goal.sh` starts its own throwaway MySQL and the backend and checks the history of the automatic weekly goal (days of the active plan, 3 without a plan) in `gym_auto_goal_changes` (migration 47, run twice): a rise counts from this week on Monday and Tuesday and from next Monday otherwise, a drop counts at once and a week already reached closes (XP, streak, achievements), two changes in the same week leave only the last one, a plan deleted goes back to 3, the first plan of a new account made after Tuesday stays 3 until Monday (made on Monday or Tuesday it counts at once), and a chosen goal in force wins over the history. It calls every endpoint that changes the days of the active plan or the active plan (`create_days`, `delete_day`, `activate_plan`, `create_plan`, `delete_plan`; `update_plan` writes nothing) with parallel requests and no deadlock. Past weeks are judged with their own goal: a late save, a date change, a workout removed from a closed week and the rebuild of the streak registry. `export.php` has `auto_weekly_goal_changes` next to `weekly_goal_changes`. The cases with a fixed «now» (rise and drop, two changes in the same week, plan deleted, first plan of a new account, chosen goal in force, keeping the goal when days are added, year change) run in the four time zones at moments chosen so that, in each zone other than UTC, some have a local day or week that is not the UTC one (for example Tuesday 23:50 in Los Angeles, already Wednesday in UTC, or Monday 00:10 in Tokyo, still Sunday in UTC), so a rule that read in UTC the instant it receives would fail them; in UTC itself the two readings are the same. In America/Los_Angeles the year-change case gives the same result with both readings, so it does not tell the time zone apart there. These cases hand the instant to `record_auto_goal_change` and `keep_weekly_goal_for_new_days` themselves: they do not go through `user_now()` or the reading of the request's time zone (that «today» and the week follow the device's time zone for workouts is checked by `time_zone.sh`, which needs a running backend). The cases that call the endpoints and the past weeks also run in the four time zones, but they read the real clock: they tell the time zones apart only when, at the time of the run, the four zones are not all on the same side of the Tuesday-to-Wednesday or Sunday-to-Monday change, so they do it in some runs and not in all of them. The migration, the export, the account deletion and the parallel requests run once.
* `rename_day.sh` starts its own throwaway MySQL and the backend and checks `workout/update_day.php`, which renames a day of a plan (`{ day_id, name }`): only the name changes (the order and the other days stay as they are), spaces at the ends are removed, the name must have something visible (a name of only spaces or zero-width characters is refused as empty), must not contain characters that are not allowed (control characters such as a tab or a line break, text-direction and other format characters; the joiner of composite emoji is fine; the answer says so), a huge name is refused too, and it can have at most 50 characters counted as characters (50 accented letters or emoji pass, 51 do not), two days can have the same name, another user's day is a 404, a read-only plan a 409 (`plan_read_only`), and the history of workouts already done shows the new name. It registers no account: the test accounts are written straight into the database.
* `reorder_day.sh` starts its own throwaway MySQL and the backend (4 PHP processes) and checks `workout/reorder_day.php`, which moves a day of a plan one place up or down (`{ day_id, direction }`, `direction` is `up` or `down`): the day swaps with its neighbour and the days of the plan are numbered 1..n again (also from gaps or ties in `day_order`, writing only the rows that change), the response lists all the days in the new order, and `read_plans.php` shows them in the same order. The first day «up» and the last one «down» do nothing (200). Only `day_order` changes: names, exercises (they stay with their day) and the other plans stay as they are. Another user's day is a 404, a read-only plan a 409 (`plan_read_only`), a wrong or missing direction or a missing `day_id` a 400, no session a 401. The day proposed for the next workout (Home and Focus) follows the new order. With two connections: the request waits for the plan lock held by a day deletion or an addition in progress (no 1213 deadlock, orders 1..n at the end, and if the day to move is the deleted one, a 404), two moves at the same time on the same plan queue up, and another user moving their own plan neither blocks it nor deadlocks with it. It registers no account: the test accounts are written straight into the database.
* `add_exercise_locks.sh` starts its own throwaway MySQL and the backend (8 PHP processes) and checks that adding (`workout/add_exercise.php`) and editing (`workout/update_exercise.php`) exercises of a plan with requests at the same time does not fail with the 1213 deadlock (503). Thirteen cases of 60 requests each (6 at the same time, 10 times over): adding to different days of one plan, empty or with exercises; adding to the same day, empty or with exercises; adding for different users, to empty days or days with exercises; editing neighbouring exercises of one day (3 to 3, 3 to 5, 5 to 2 and 0 to 3 sets), editing the same exercise six times at once, editing neighbouring exercises of different users; and adds and edits together on three days. In each case all the requests end with 201 (add) or 200 (edit), the server log has no deadlock, the positions of the day are 1..n with no duplicates and every exercise has the right number of sets. Then the limit of 30 exercises a day: with 29 exercises and six adds at the same time, one is a 201 and five are a 409 `too_many_plan_exercises` (five times over), and every day ends with 30 exercises. Then five cases with a second connection: it holds the lock of the day row and has inserted the 30th exercise without confirming (the add waits, then sees the full day and answers 409); it deletes the day as `WorkoutDay::delete()` does without confirming (the add waits, then answers 404 where it used to fail with 503, and writes nothing); it deletes the plan, or the account, as `WorkoutPlan::delete()` and `User::deleteRecords()` do and stops before the days (the add waits, the deletion is confirmed with no 1213 and the add answers 404 and writes nothing: two cases); and, in REPEATABLE READ, it reads the maximum position of another empty day with a shared lock and only then inserts (the add to the first day must not take a gap lock, so the insert of the second connection succeeds with no 1213 and the add answers 201). The other answers are the same as before. It registers no account: the test accounts are written straight into the database.
* `achievement_endpoints.sh` starts its own throwaway MySQL and the backend and checks that the achievement names in `gamification/profile.php` and in the `unlocked_achievements` after a save come out in the language of the account, even against the `X-Locale` header: English for an English account, Italian for an Italian one or one with the default language. `achievement_labels.sh`, in the list above, checks that every achievement has its Italian and English name in `backend/lang`.
* `email_verify.sh` starts its own throwaway MySQL and the backend and checks email confirmation: migration 39, the 6-digit code (30 minutes, 5 attempts, resend limits), the `403 email_unverified` block from day 8 and the endpoints that stay open, `user/confirm_email.php`, `user/resend_email_code.php`, `user/change_email.php`, `user/cancel_email_change.php`, and the nightly purge of unconfirmed accounts. `email_verify_rules.sh` checks the pure rules in four time zones and needs no database.
* `signup_codes.sh` starts its own throwaway MySQL and the backend with several PHP processes and checks the sign-up codes:
  * migration 40 (also re-run and interrupted halfway);
  * `signup_code` in `user/register.php` (three spellings of one code, invalid/disabled/expired/exhausted codes with no account created, the limit of 10 unusable codes per hour per IP, the last place fought over by parallel sign-ups);
  * the early check in `user/check_availability.php`;
  * the hook into email confirmation (`user/confirm_email.php` and password recovery): within and after the 7 days, code turned off meanwhile, account already on a better tier or with a later end date (the code never makes an account worse, and the response of `user/confirm_email.php` then describes the account's tier and last day), address change that applies nothing, two late confirmations on the last place. Note: `signup_code.tier` and `duration_days` in `user/read.php` are the code's own, to show a pending code, while in `user/confirm_email.php` with `applied`, `signup_code.tier` and `tier_last_day` describe the account;
  * places freed or kept when an account is deleted, the nightly purge, `signup_code`/`tier_until`/`tier_last_day` in `user/read.php`, the export and `api/admin/signup_codes.php` (paged list, detail, create, edit, delete).

  `signup_code_rules.sh` checks the pure rules in four time zones and needs no database.
* `free_limits.sh` starts its own throwaway MySQL and the backend and checks the Free limits of 2 workout plans, 4 days and 10 personal exercises, the Plus and Pro ones, the read-only workout plans after moving to a lower tier, `workout/delete_day.php`, `tier`/`limits`/`features` in `user/read.php` and the reduced `dashboard.php`.
* `weight_unit.sh` starts its own throwaway MySQL and the backend and checks the weight unit of the account: migration 41 (also re-run), `weight_unit` (`kg` or `lb`, default `kg`) in `user/read.php`, `user/update_settings.php` (invalid value: 400) and `user/register.php` (missing: `kg`; invalid: 400 and no account created), and `user/suggested_unit.php`, which proposes `lb` only when the first tag of `Accept-Language` has region US, with its per-IP limit. It also checks that the weight limit message of `workout/record_workout.php` states the limit in the user's unit (999.99 kg, or 2204.5 lb for an account in `lb`; the limit itself does not change). Data stay in kg.
* `export_units.sh` has the same setup and checks that `user/export.php` follows the account's unit: the `units` header, set weights, body weight and circumferences in lb and inches for an account in `lb` and unchanged for one in `kg`, `lifetime_volume_kg` always in kg. The conversions themselves are checked by `units.sh`, in the list above, against a fixture generated from the JS modules.
* `modules.sh` starts its own throwaway MySQL and the backend and checks the optional modules of the account:
  * migration 42 (on a database with users, also re-run: existing accounts get `modules_chosen_at`, nothing changes the second time);
  * `modules` and `modules_chosen` in `user/read.php` (a new account is registered with all five modules off, an existing one has them all on);
  * `modules` and `modules_chosen` in the response of `user/login.php` and of `user/mobile_login.php`;
  * `user/update_settings.php` with a partial `modules` object (unknown key or non-boolean value: 400 and no change) and `modules_chosen: true`, which closes the first-use screen "What are you interested in?" (shown once, after the email is confirmed; the date is written only the first time; any other value: 400);
  * the module columns in `user/export.php`.

  No endpoint is blocked by a module: "off" is display only.
* `group_visibility.sh` starts its own throwaway MySQL and the backend and checks the visibility of the account in groups: migration 43 (also re-run), `group_visibility` in `user/read.php` (the saved values) and `user/update_settings.php` (partial object, unknown key or non-boolean value: 400 and no change), and the leaderboard of `groups/read.php`. `visibility` is what the viewer sees (volume only with workouts shown, streak and level only with the Levels module on), a board the viewer cannot see is empty, the rows are only the members who show that datum, a datum hidden by the viewer or by the member is `null` in the row, and the list of members never changes.
* `home.sh` starts its own throwaway MySQL and the backend and checks the server side of the Home: migration 44 (also re-run, on a database with users and workouts), the plan day saved with a workout (`workout/record_workout.php`: the day when every element gives the same one and it belongs to a plan of the account, otherwise `NULL`, never an error) and read back with `day_id` and `day_name` by `workout_history/read.php` (both `null` once the day is deleted), the four extra fields of `workout_stats/dashboard.php` (`today`, `trained_today` and `week_days` in UTC, Europe/Rome, America/Los_Angeles and Asia/Tokyo, also around midnight; `next_day`, the day after the last workout's day, wrapping around), the same day as `next_day_id` in `workout/read_plans.php`, the preferences of `user/read.php` and `user/update_settings.php` (`home_layout`, `module_offer`, `module_offer_answer`: valid and invalid values) and the account export. `home_rules.sh` needs no database: it checks the pure rules in `backend/lib/home_rules.php`.
* `plates.sh` starts its own throwaway MySQL and the backend and checks the data of the plate calculator: migration 46 (on a database with users, also re-run and interrupted halfway), `focus_tools.plates`, `plate_setup` and `exercise_bars` in `user/read.php` and `user/update_settings.php` (valid and invalid values, back to the defaults with `null`, `exercise_bars` cleaned when a custom bar is removed, never written from the settings), the bar choices sent with `workout/record_workout.php` (bad entries ignored, the workout is saved all the same; an error halfway undoes everything, the map included) and the account export. `plate_rules.sh` needs no database: it checks the pure rules in `backend/lib/plate_rules.php`.
* `sostituisci_allenamento_rollback.sh` starts its own throwaway MySQL and checks that an error after the deletion leaves the old workout, its sets, rewards and totals untouched. `sostituisci_allenamento_concorrenza.sh` uses the same setup as the rollback script (its own throwaway MySQL) but checks three things about requests of the same user that overlap: the snapshot (a replacement that waits for the lock sees what the other request has just confirmed: rest between sessions with XP, session count), the concurrent deletion (the old workout is deleted by another request first: `replaced_workout_id` is null and `workout_history/delete.php` answers 404), and the deadlock (replacements and normal saves that write the bar choice all answer 201, with no «Deadlock» error in the log of the built-in PHP server, where the endpoint logs its errors).
* `correggi_serie.sh` starts its own throwaway MySQL and the backend and checks the correction of a set of an already saved workout: `workout_history/update_set.php` (weight in kg, reps, technique; a set of another user or that does not exist: 404; out-of-range values: 400 with `invalid_weight`, `invalid_reps` or `invalid_technique`; a correction identical to what is saved (also resending a value as it was saved: `"05"` is `"5"`, a technique empty or of spaces is none) writes nothing and is not counted in the rate limit, nor are requests rejected by the initial checks (400, 404); warm-up sets stay warm-up and keep no technique; two simultaneous corrections of the same set count the volume once; `set_correct_user` rate limit), the lifetime volume moving by the difference in volume of the set (never below zero), points, levels, rewards, streak and achievements staying as they are, and the `id` of every set in `workout_history/read.php`.
* `legal_pages.sh` needs no instance or Docker either: it reads `public/` and checks that the Italian and English privacy policy and terms keep the same structure (sections, anchors, numbers, dates, alternates).

Throwaway accounts are on Free: the shell tests that go over the Free limits or read the full dashboard (`write_limits.sh`, `exercises_access.sh`, `recovery.sh`, `primary_muscle.sh`, `warmup_sets.sh`, `time_zone.sh`, `first_use.sh`) move their accounts to Plus with direct SQL and need `DB_SQL_CMD` (a command that reads SQL from stdin on the database of the instance under test, as in `admin_tiers.sh`; see `tests/lib/tier.sh`).

### Blog (optional)

The PHP engine lives in `blog/`; articles are Markdown files in `blog/content/`, which are not part of the repository. See [`blog/content/README.md`](blog/content/README.md) for the format and local testing.

## Database setup & updates

### Fresh install (cloned from scratch)

Import `backend/database/gym_progress_tracker.sql` and you are done. It includes the complete unified schema: auth (including mobile API tokens and password recovery), workout plans, history, relational sets, body stats, gamification (weekly streak, XP, levels, exercise progression, achievements), groups, user consents, rate limiting, and default exercises.

### Updating an existing database

To upgrade an older database instance, execute:

* `backend/database/schema_alter_migrations.sql`: numbered, cumulative sections. They contain the `ALTER TABLE` statements (user profile and recovery fields, notes, intensity techniques, gamification, password change timestamps, last login, data from Apple Health / Health Connect, workout duration, personal exercises with approval status, admin flag), plus idempotent `CREATE TABLE IF NOT EXISTS` statements for tables introduced after the initial release (history/sets, gamification, rate limiting, mobile API tokens, password recovery, consents, groups). Run each section once: the `ALTER` statements are not idempotent.

When a release adds a section, only add columns and tables and remove the old ones in a later release: this way the previous version keeps working with the new schema.

## License

The code is distributed under the [PolyForm Noncommercial 1.0.0](LICENSE.md) license:
you can use, study and modify it for noncommercial purposes.
For commercial use, contact me at info@liftindex.app.

## Author

Andrea Costamagna
[GitHub](https://github.com/costaaaaa)

---

If you find this project useful, consider giving it a ⭐ on GitHub!

---

# 🇮🇹 Italiano

[🇬🇧 English Version](#liftindex)

## Descrizione

LiftIndex (repository `gym-progress-tracker`) è un'applicazione web pensata per chi desidera tenere traccia dei propri allenamenti in palestra in modo semplice e flessibile, nel dettaglio.

Con questo strumento è possibile:

* Creare e gestire schede di allenamento (il piano Gratis ammette 2 schede, 4 giorni per scheda e 10 esercizi personali; Plus e Pro 50, 14 e 30; sopra i limiti del piano una scheda diventa di sola lettura, non viene mai cancellata);
* Utilizzare la Modalità Focus per un'esperienza immersiva durante l'allenamento con timer di recupero integrati;
* Aggiungere esercizi e sessioni di allenamento alla scheda attiva;
* Visualizzare statistiche approfondite sull'andamento degli esercizi nel tempo;
* Calcolare metriche come:

  * Volume totale
  * Ripetizioni totali
  * Volume per serie
  * Volume per ripetizione
  * 1RM stimato e record personali (PR) per ogni esercizio;
* Esplorare i dati tramite grafici interattivi;
* Allenarsi insieme agli amici nei gruppi e condividere l'allenamento come immagine.

## Funzionalità principali

* Gestione multi-scheda
* Modalità Focus: interfaccia dedicata per l'allenamento in tempo reale con timer di recupero integrati e feedback aptico
* Sessione flessibile: serie dell'ultima volta con le tecniche di intensità, salto di una singola serie, serie di riscaldamento dalla scheda (con "Salta riscaldamento"); (Premium) cambio o aggiunta di un esercizio durante l'allenamento (solo per la sessione)
* Autosave: salvataggio locale automatico per non perdere i progressi in Focus Mode
* Durata dell'allenamento: salvata con ogni sessione
* Dashboard Avanzata: interfaccia a hub per una consultazione rapida e chiara (Progressi Workout e Misure Corporee)
* Statistiche Globali: tracciamento frequenza (settimanale) e volume totale (mensile)
* Cronologia: allenamenti passati per mese; si può cambiare la data o eliminare una sessione
* Body Stats: tracciamento delle misure corporee, circonferenze e visualizzazione grafica
* Gamification: punti XP, livello atleta, maestria per singolo esercizio, streak settimanale e achievement sbloccabili
* Gruppi: crea un gruppo di amici o della palestra, invita con un codice o un link e confrontatevi nella classifica settimanale
* Card da condividere: l'allenamento diventa un'immagine, con template e una tua foto (si sposta e si ingrandisce)
* Esercizi personali: non trovi un esercizio? Crealo; l'app suggerisce nomi simili ("Forse cercavi…") per evitare doppioni. Un esercizio personale lo vedi solo tu finché un admin non lo approva per tutti
* Pagina admin (`/admin`): coda di moderazione degli esercizi personali. Gli admin si assegnano solo da riga di comando (`backend/tools/admin.php`)
* Visualizzatore Recupero Muscolare: mappa anatomica per monitorare l'affaticamento e il recupero dei gruppi muscolari
* Apple Salute e Health Connect *(app mobile)*: peso, % grasso e girovita sincronizzati nei due sensi; gli allenamenti in Focus finiscono in Salute. Sul web, Misure Corporee rimanda all'app
* Aggiunta e modifica di esercizi con supporto a tecniche di intensità (Drop set, Rest-pause, Super set)
* Progressi Mirati: panoramica di tutti gli esercizi divisi per muscolo, con 1RM stimato, andamento, record personali e preferiti; tocca un esercizio per grafico e cronologia di dettaglio
* Selezione della scheda attiva
* Autenticazione sicura: login basato su sessione (il cookie dura 30 giorni con «Resta collegato», altrimenti fino alla chiusura del browser) con hashing bcrypt lato server, un'unica regola per le password, rate limiting e recupero password via email
* Privacy fin dal progetto: consensi informati (termini, dati sulla salute), pagine di privacy policy e termini, export completo dei dati, eliminazione dell'account, pulizia periodica dei dati non più necessari
* API pronte per il mobile: lo stesso backend PHP serve anche un client mobile nativo tramite token Bearer
* Blog: motore blog in PHP renderizzato lato server (articoli in Markdown, meta SEO e JSON-LD)
* Tema Chiaro / Scuro: supporto al cambio tema personalizzato persistente

## Tecnologie utilizzate

* React (v18) con Vite
* Material UI (MUI) per l'interfaccia utente
* Recharts per la visualizzazione dei dati
* PHP (Architettura REST API con PDO)
* MySQL per il salvataggio dei dati utente
* ESLint per il lint del frontend
* Umami (self-hosted, senza cookie) per statistiche di utilizzo rispettose della privacy, solo se configurato

## Sicurezza

* Le password sono hashate lato server con bcrypt (`password_hash` / `password_verify`); il testo in chiaro viaggia solo su HTTPS e non viene mai memorizzato.
* La migrazione è trasparente: gli account con hash più vecchi vengono ri-hashati automaticamente in bcrypt al primo login andato a buon fine (`backend/tools/wrap_legacy_hashes.php` avvolge i vecchi hash in un colpo solo).
* L'app web usa le sessioni PHP; ogni richiesta usa `credentials: 'include'`. La sessione nasce solo al login (nessun cookie né file di sessione per le visite anonime); la casella «Resta collegato per 30 giorni» fa durare il cookie 30 giorni, altrimenti finisce con il browser. Il login, e ogni scrittura fatta con una sessione web già aperta, ricevono 403 se la richiesta arriva da un `Origin` non consentito.
* Il client mobile usa token Bearer (`backend/api/user/mobile_login.php` e `mobile_logout.php`): nel database finisce solo l'hash SHA-256 del token, con scadenza scorrevole di 30 giorni.
* Il rate limiting sugli endpoint di autenticazione, recupero password, gruppi, creazione di esercizi e suggerimenti di esercizi simili mitiga gli abusi.
* Conservazione dei dati: `backend/tools/purge.php` (da lanciare ogni giorno dal cron) elimina token scaduti, link di reset usati o scaduti, codici di conferma dell'email scaduti e contatori del rate limiter scaduti. Si occupa anche degli account che non hanno mai confermato l'email: un avviso al giorno 30 e uno al giorno 35 dalla registrazione, eliminazione alla prima pulizia dopo 37 giorni (e almeno 47 ore dopo il secondo avviso); gli admin non si eliminano mai. Un passo per account a notte. Esce con stato 1 se un account è fallito (avviso che non è partito, eliminazione non riuscita), così il log del cron lo mostra. Eliminando un account (dall'utente o da questa pulizia) restano solo gli usi applicati di un codice di registrazione, con `user_id` NULL, perché contano i posti del codice; gli usi in attesa o mancati vanno via con l'account.

## Come provarlo

Puoi provare l'app su [LiftIndex](https://liftindex.app/).

## Installazione locale (facoltativa)

### Requisiti

* Node.js e npm
* PHP 7.4+ e MySQL (es. tramite XAMPP, MAMP)

### Guida all'installazione

1. Clona la repository:

   ```bash
   git clone https://github.com/costaaaaa/gym-progress-tracker.git
   cd gym-progress-tracker
   ```
2. Installa le dipendenze frontend e compila:

   ```bash
   npm install
   npm run build
   ```
3. Importa il database MySQL: vedi [Setup e aggiornamento del database](#setup-e-aggiornamento-del-database) più sotto.
4. Configura i dati di accesso al database nel file `backend/config/database.php` (copiando da `backend/config/database.php.example`).
5. Avvia il server locale (es. con XAMPP) e assicurati che i file PHP siano serviti correttamente. In sviluppo Vite gira `/backend/` a `http://localhost/gym-progress-tracker/backend/` (proxy in `vite.config.js`), quindi la cartella del repo deve essere raggiungibile a quel percorso; per un backend altrove imposta `BACKEND_URL` (es. `BACKEND_URL=http://localhost:8080/backend/ npm run dev`).
6. Avvia l'app React (Vite sulla porta 3000):
   ```bash
   npm start
   ```
7. Facoltativo: controlla il codice con `npm run lint` e le traduzioni con `npm run i18n:check` (chiavi presenti in `it.json` e `en.json`, `{{variabili}}` e tag uguali, chiavi usate nel codice che esistono).

### Variabili d'ambiente del server (facoltative)

| Variabile | A cosa serve |
|---|---|
| `CORS_ALLOWED_ORIGINS` | Origin consentiti, separati da virgola (default: localhost:3000 e il dominio di produzione). Le scritture con la sessione web da un altro origin ricevono 403: con `vite --host` da un IP di rete locale aggiungi quell'origin (es. `http://192.168.1.20:3000`) |
| `APP_PUBLIC_URL` | URL pubblico dell'app, usato nei link inviati per email |
| `MAIL_DRIVER` | `log` (predefinito, solo sviluppo: scrive l'email nel log degli errori PHP, non invia nulla), `mail` (`mail()` di PHP, cioè il sendmail del server) o `brevo` (API transazionale Brevo, richiede `MAIL_API_KEY`) |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Mittente delle email (il nome è "LiftIndex" se omesso) |
| `MAIL_LOG_FULL` | Con il driver `log`, `1` mostra in sviluppo il link di reset completo |
| `RL_*`, `RATE_LIMITER_DRIVER` | Soglie e driver del rate limiting |
| `LEGACY_STATS_PURGE_FROM` | Data facoltativa (`AAAA-MM-GG`) da cui `purge.php` elimina le misure corporee inserite prima che esistesse il consenso sui dati sulla salute; spenta se non impostata |

Variabili di build del frontend (Vite, `VITE_*`, lette in fase di build): `VITE_UMAMI_SRC` e `VITE_UMAMI_WEBSITE_ID` attivano lo script di Umami; se una delle due manca, lo script non viene caricato.

### Strumenti da riga di comando

In `backend/tools/` (solo CLI, via HTTP rispondono 404): `admin.php list|grant|revoke <utente>` gestisce gli admin, `tier.php show|set <utente> ...` mostra o imposta il livello dell'account (free, plus, pro) con un ultimo giorno valido facoltativo (gli admin possono farlo anche dalla sezione «Livello utente» di `/admin`), `purge.php [--dry-run]` elimina i dati non più necessari, `wrap_legacy_hashes.php [--dry-run]` avvolge in bcrypt i vecchi hash delle password.

### Test

`tests/*.sh` sono controlli di integrazione (regole di accesso a esercizi personali e gruppi, regole della sincronizzazione con Apple Salute / Health Connect) da lanciare contro un'istanza attiva, per esempio `tests/groups_access.sh http://localhost/gym-progress-tracker/backend/`. Registrano account usa e getta e li cancellano alla fine: vanno usati su un'istanza locale o di prova, **mai in produzione**.

`sostituisci_allenamento.sh <url>` controlla il campo facoltativo `replaces_workout_id` di `workout/record_workout.php`: la richiesta cancella il vecchio allenamento (togliendo quello che aveva dato: XP, livelli, volume, premi, come fa `workout_history/delete.php`) e salva il nuovo in una sola transazione, quindi i conti della risposta sono quelli del solo nuovo. Un id che non esiste o è di un altro utente non cancella nulla (il nuovo si salva lo stesso, `replaced_workout_id` è `null` nei due casi); un reinvio con la stessa `idempotency_key` risponde «già salvato» prima di guardare il campo; un id non valido è un 400. Registra account usa e getta (mai in produzione).

Alcuni test fanno eccezione e non richiedono un'istanza attiva:

* Quelli con accanto un `tests/*_test.php` (`achievement_labels`, `admin_notify`, `blog_calculator`, `blog_mcp`, `blog_plans`, `client_ip`, `client_time`, `gamification_rules`, `muscle_rules`, `recovery_rules`, `signup_code_rules`, `tier_limits`, `tier_rules`, `units`, `validation_limits`, `web_session`, `weekly_sets`) eseguono quel file con il PHP dell'immagine web, in Docker, e non richiedono un'istanza attiva né un database.
* Neanche `forgot_parallel.sh` richiede un'istanza attiva o un database: avvia da solo in Docker un MySQL usa e getta e il backend.
* `workout_plan_active.sh` è un controllo a livello di modello dell'attivazione delle schede, con il suo `_test.php`. Neanche questo richiede un'istanza attiva o un database.
* `delete_cascade.sh` avvia un suo MySQL usa e getta e controlla che cancellare una scheda o un account non lasci righe orfane.
* `delete_account.sh` avvia un suo MySQL usa e getta e il backend e controlla che l'eliminazione dell'account (`user/delete.php`) distingua la password sbagliata dall'errore del database. Password sbagliata: 400 «Password non corretta» e un tentativo in più nel contatore della password. Password giusta ma DELETE che fallisce (un trigger sul database di prova): 500 con il testo di errore del server, contatore fermo, account e dati ancora presenti; tolto il trigger, la stessa richiesta elimina l'account. Chiama anche `User::deleteAccount()` su un id mancante e su un utente che non c'è: in entrambi i casi lancia un'eccezione invece di ritornare false. Gli account di prova si scrivono direttamente nel database.
* `delete_locks.sh` avvia un suo MySQL usa e getta e il backend (4 processi PHP) e controlla che eliminare un account (`user/delete.php`), eliminare una scheda (`workout/delete_plan.php`) e la rinomina di un utente o di un gruppo segnalato da parte di un admin (`admin/reports.php`, `rename_user` e `rename_group`) prendano i blocchi nello stesso ordine degli altri scrittori (l'utente, poi le schede, poi i giorni; per la rinomina, l'utente o il gruppo prima della segnalazione), così le richieste contemporanee si mettono in fila invece di fallire con lo stallo 1213 (500 o 503). Dieci casi a due connessioni: una connessione di prova tiene aperta la prima operazione, con le stesse istruzioni nello stesso ordine del codice corretto, mentre l'endpoint vero fa la seconda (eliminare due volte la stessa scheda, eliminare un giorno e l'account, l'account contro attivare una scheda, aggiungere giorni, eliminare una scheda o un giorno, attivare una scheda contro l'eliminazione dell'account o di una scheda, la rinomina di un utente segnalato contro l'eliminazione del suo account e la rinomina di un gruppo segnalato contro l'eliminazione dell'account del suo proprietario); poi le due rinomine senza concorrenza (utente: riuscita, già chiusa, nome preso, utente già eliminato; gruppo: riuscita, gruppo già eliminato); poi quattro richieste `delete_plan.php` insieme sulla stessa scheda, per tre giri, e, per sei giri, una rinomina e l'eliminazione dell'account come due richieste vere partite insieme (di solito la rinomina finisce prima, a volte trova l'account già eliminato: il caso non prova in modo affidabile la concorrenza, controlla solo che le due finiscano in uno stato coerente). Le risposte degli endpoint restano quelle di prima, tranne le rinomine che trovano l'account o il gruppo appena eliminato: rispondono 409 `user_gone` o `group_gone` dove prima fallivano con lo stallo (500). Nel log del server non c'è nessuno stallo. Non registra account: quelli di prova si scrivono direttamente nel database.
* `schema_avanzi.sh` avvia un suo MySQL usa e getta e il backend, chiama gli endpoint veri e controlla che salvataggio, storico, cambio data, cancellazione ed esportazione funzionino con `gym_workout_history.exercises` facoltativa e di nuovo dopo la migrazione 38, che elimina le colonne non più usate e la tabella `gym_progress`, e che gli altri dati restino intatti.
* `plan_consistency.sh` ha la stessa preparazione, chiama gli endpoint delle schede e controlla che `create_days.php` salvi tutti i giorni o nessuno se un inserimento fallisce a metà, che creare una scheda con `is_active` lasci una sola scheda attiva e che `update_plan.php` senza `is_active` lasci com'era lo stato della scheda.
* `create_plan_days.sh` avvia un suo MySQL usa e getta e il backend e controlla il campo facoltativo `days` di `create_plan.php` (un array di `{ "name": "…" }`): la scheda e i suoi giorni nascono in una sola transazione, tutto o niente (un errore a metà non lascia nessuna scheda), i tetti di schede e giorni del livello si controllano prima di creare qualcosa (409 `too_many_plans` / `too_many_days`), un `days` malformato è un 400, la prima scheda resta l'unica attiva e senza `days` la richiesta e la risposta sono quelle di sempre. `create_days.php` resta per i client che usano ancora le due richieste.
* `add_day.sh` avvia un suo MySQL usa e getta e il backend (4 processi PHP) e controlla `create_days.php` su una scheda che ha già dei giorni: i giorni nuovi vanno dopo l'ultimo (anche dopo un'eliminazione e con richieste contemporanee, perché la scheda è bloccata), i nomi si controllano come in `create_plan.php` (un nome mancante, non di testo o vuoto è un 400 e non si crea niente), il tetto del livello si conta sotto lo stesso blocco (409 `too_many_days`), le schede in sola lettura restano un 409 e quella di un altro utente un 404. Il campo facoltativo `keep_weekly_goal: true` lascia com'è l'obiettivo settimanale automatico quando i giorni nuovi lo cambierebbero (scheda attiva, nessun obiettivo scelto in vigore; scritto dalla settimana in corso qualunque sia il giorno, nei quattro fusi; un cambio già fissato per il lunedì dopo resta), e la risposta ha `weekly_goal`. L'obiettivo automatico si ferma a 7 giorni e `read_plans.php` ed `export.php` ordinano i giorni anche per `id`.
* `auto_goal.sh` avvia un suo MySQL usa e getta e il backend e controlla la storia dell'obiettivo settimanale automatico (giorni della scheda attiva, 3 senza scheda) in `gym_auto_goal_changes` (migrazione 47, lanciata due volte): una salita vale da questa settimana se è lunedì o martedì, dal lunedì dopo negli altri giorni; una discesa vale subito e una settimana già raggiunta si chiude (XP, streak, traguardi); due cambi nella stessa settimana lasciano solo l'ultimo; una scheda eliminata riporta a 3; la prima scheda di un account nuovo fatta dopo il martedì resta 3 fino a lunedì (fatta di lunedì o martedì vale subito); un obiettivo scelto in vigore vince sulla storia. Chiama ogni endpoint che cambia i giorni della scheda attiva o la scheda attiva (`create_days`, `delete_day`, `activate_plan`, `create_plan`, `delete_plan`; `update_plan` non scrive niente) anche con richieste contemporanee e senza stalli. Le settimane passate si giudicano con il loro obiettivo: salvataggio in ritardo, cambio data, allenamento tolto da una settimana chiusa e ricostruzione del registro dello streak. `export.php` ha `auto_weekly_goal_changes` accanto a `weekly_goal_changes`. I casi con «adesso» fissato (salita e discesa, due cambi nella stessa settimana, scheda eliminata, prima scheda di un account nuovo, obiettivo scelto in vigore, obiettivo tenuto quando si aggiungono giorni, cambio d'anno) girano nei quattro fusi in istanti scelti in modo che, in ogni fuso diverso da UTC, alcuni abbiano il giorno o la settimana locale diversi da quelli UTC (per esempio martedì 23:50 a Los Angeles, in UTC già mercoledì, o lunedì 00:10 a Tokyo, in UTC ancora domenica), così una regola che leggesse in UTC l'istante che riceve li farebbe fallire; in UTC le due letture coincidono. A Los Angeles il caso del cambio d'anno dà lo stesso esito con le due letture, quindi lì non distingue il fuso. Questi casi passano l'istante a `record_auto_goal_change` e a `keep_weekly_goal_for_new_days` da soli: non passano da `user_now()` né dalla lettura del fuso della richiesta (che «oggi» e la settimana seguano il fuso del dispositivo, per gli allenamenti, lo controlla `time_zone.sh`, che chiede un backend acceso). I casi che chiamano gli endpoint e le settimane passate girano anch'essi nei quattro fusi, ma leggono l'orologio vero: distinguono il fuso solo quando, all'ora del lancio, i quattro fusi non stanno tutti dallo stesso lato del passaggio da martedì a mercoledì o da domenica a lunedì, quindi lo fanno in certi lanci e non in tutti. Migrazione, export, eliminazione dell'account e richieste contemporanee girano una volta sola.
* `rename_day.sh` avvia un suo MySQL usa e getta e il backend e controlla `workout/update_day.php`, che rinomina un giorno di una scheda (`{ day_id, name }`): cambia solo il nome (l'ordine e gli altri giorni restano), gli spazi in testa e in coda si tolgono, il nome deve avere qualcosa di visibile (di soli spazi o caratteri a larghezza zero è rifiutato come vuoto), non può contenere caratteri non ammessi (di controllo come tabulazione e a capo, di inversione del testo e altri di formato; il joiner delle emoji composte va bene; la risposta lo dice), anche un nome enorme è rifiutato, e può avere al massimo 50 caratteri contati come caratteri (50 lettere accentate o emoji passano, 51 no), due giorni possono avere lo stesso nome, il giorno di un altro utente è un 404, una scheda in sola lettura un 409 (`plan_read_only`), e lo storico degli allenamenti già fatti mostra il nome nuovo. Non registra account: quelli di prova si scrivono direttamente nel database.
* `reorder_day.sh` avvia un suo MySQL usa e getta e il backend (4 processi PHP) e controlla `workout/reorder_day.php`, che sposta un giorno di una scheda di un posto, su o giù (`{ day_id, direction }`, `direction` è `up` o `down`): il giorno scambia posto con il vicino e i giorni della scheda si rinumerano 1..n (anche da buchi o pareggi in `day_order`, scrivendo solo le righe che cambiano), la risposta elenca tutti i giorni nell'ordine nuovo e `read_plans.php` li mostra nello stesso ordine. Il primo giorno «su» e l'ultimo «giù» non fanno niente (200). Cambia solo `day_order`: nomi, esercizi (restano con il loro giorno) e le altre schede restano. Il giorno di un altro utente è un 404, una scheda in sola lettura un 409 (`plan_read_only`), una direzione sbagliata o mancante o un `day_id` mancante un 400, senza sessione un 401. Il giorno proposto per il prossimo allenamento (Home e Focus) segue il nuovo ordine. A due connessioni: la richiesta aspetta il blocco della scheda preso da un'eliminazione di giorno o da un'aggiunta in corso (nessuno stallo 1213, ordini 1..n alla fine, e se il giorno da spostare è quello eliminato un 404), due riordini insieme sulla stessa scheda si mettono in fila, e un altro utente che riordina la sua scheda non la ferma né va in stallo con lei. Non registra account: quelli di prova si scrivono direttamente nel database.
* `add_exercise_locks.sh` avvia un suo MySQL usa e getta e il backend (8 processi PHP) e controlla che aggiungere (`workout/add_exercise.php`) e modificare (`workout/update_exercise.php`) esercizi di una scheda con richieste contemporanee non fallisca con lo stallo 1213 (503). Tredici casi da 60 richieste (6 insieme, per 10 giri): aggiunte a giorni diversi della stessa scheda, vuoti o con esercizi; aggiunte allo stesso giorno, vuoto o con esercizi; aggiunte di utenti diversi, a giorni vuoti o con esercizi; modifica di esercizi vicini dello stesso giorno (da 3 a 3, da 3 a 5, da 5 a 2 e da 0 a 3 serie), modifica dello stesso esercizio sei volte insieme, modifica di esercizi vicini di utenti diversi; e aggiunte e modifiche insieme su tre giorni. In ogni caso tutte le richieste finiscono con 201 (aggiunta) o 200 (modifica), il log del server non ha stalli, le posizioni del giorno sono 1..n senza doppi e ogni esercizio ha il numero di serie giusto. Poi il tetto di 30 esercizi per giorno: con 29 esercizi e sei aggiunte insieme una è 201 e cinque sono 409 `too_many_plan_exercises` (per cinque giri), e ogni giorno finisce con 30 esercizi. Poi cinque casi con una seconda connessione: tiene il blocco della riga del giorno e ha inserito il trentesimo esercizio senza confermare (l'aggiunta aspetta, poi vede il giorno pieno e risponde 409); elimina il giorno come fa `WorkoutDay::delete()` senza confermare (l'aggiunta aspetta, poi risponde 404 dove prima falliva con 503, e non scrive niente); elimina la scheda, o l'account, come fanno `WorkoutPlan::delete()` e `User::deleteRecords()` e si ferma prima dei giorni (l'aggiunta aspetta, l'eliminazione si conferma senza 1213 e l'aggiunta risponde 404 e non scrive niente: due casi); e, in REPEATABLE READ, legge con un blocco condiviso la posizione massima di un altro giorno vuoto e solo dopo inserisce (l'aggiunta al primo giorno non deve prendere nessun gap lock, così l'inserimento della seconda connessione riesce senza 1213 e l'aggiunta risponde 201). Le altre risposte restano quelle di prima. Non registra account: quelli di prova si scrivono direttamente nel database.
* `achievement_endpoints.sh` avvia un suo MySQL usa e getta e il backend e controlla che i nomi dei traguardi in `gamification/profile.php` e negli `unlocked_achievements` dopo un salvataggio escano nella lingua dell'account, anche contro l'header `X-Locale`: inglese per un account inglese, italiano per uno italiano o con la lingua predefinita. `achievement_labels.sh`, nell'elenco sopra, controlla che ogni traguardo abbia il nome italiano e inglese in `backend/lang`.
* `email_verify.sh` avvia un suo MySQL usa e getta e il backend e controlla la conferma dell'email: migrazione 39, codice a 6 cifre (30 minuti, 5 tentativi, limiti di reinvio), blocco `403 email_unverified` dal giorno 8 e endpoint che restano aperti, `user/confirm_email.php`, `user/resend_email_code.php`, `user/change_email.php`, `user/cancel_email_change.php` e pulizia notturna degli account non confermati. `email_verify_rules.sh` controlla le regole pure in quattro fusi orari e non richiede database.
* `signup_codes.sh` avvia un suo MySQL usa e getta e il backend con più processi PHP e controlla i codici di registrazione:
  * migrazione 40 (anche rilanciata e interrotta a metà);
  * `signup_code` in `user/register.php` (tre grafie dello stesso codice, codici non validi/spenti/scaduti/esauriti senza account creato, limite di 10 codici non utilizzabili all'ora per IP, ultimo posto conteso da registrazioni parallele);
  * controllo anticipato in `user/check_availability.php`;
  * aggancio alla conferma dell'email (`user/confirm_email.php` e recupero password): entro e dopo i 7 giorni, codice spento nel frattempo, account già a un livello migliore o con una scadenza più lontana (il codice non peggiora mai l'account, e la risposta di `user/confirm_email.php` descrive allora il livello e l'ultimo giorno dell'account), cambio di indirizzo che non riapplica nulla, due conferme tardive sull'ultimo posto. Nota: `signup_code.tier` e `duration_days` in `user/read.php` sono quelli del codice, per mostrare un codice in attesa, mentre in `user/confirm_email.php` con `applied`, `signup_code.tier` e `tier_last_day` descrivono l'account;
  * posti liberati o mantenuti quando si elimina un account, pulizia notturna, `signup_code`/`tier_until`/`tier_last_day` in `user/read.php`, esportazione e `api/admin/signup_codes.php` (elenco a pagine, dettaglio, crea, modifica, elimina).

  `signup_code_rules.sh` controlla le regole pure in quattro fusi orari e non richiede database.
* `free_limits.sh` avvia un suo MySQL usa e getta e il backend e controlla i limiti del piano Gratis di 2 schede, 4 giorni e 10 esercizi personali, quelli di Plus e Pro, le schede di sola lettura passando a un piano inferiore, `workout/delete_day.php`, `tier`/`limits`/`features` in `user/read.php` e il `dashboard.php` ridotto.
* `weight_unit.sh` avvia un suo MySQL usa e getta e il backend e controlla l'unità di peso dell'account: migrazione 41 (anche rilanciata), `weight_unit` (`kg` o `lb`, default `kg`) in `user/read.php`, `user/update_settings.php` (valore non valido: 400) e `user/register.php` (assente: `kg`; non valido: 400 e nessun account creato), e `user/suggested_unit.php`, che propone `lb` solo se il primo tag di `Accept-Language` ha regione US, con il suo limite per IP. Controlla anche che il messaggio sul limite di peso di `workout/record_workout.php` dica il limite nell'unità dell'utente (999,99 kg, oppure 2204,5 lb per un account in `lb`; il limite applicato non cambia). I dati restano in kg.
* `export_units.sh` ha la stessa preparazione e controlla che `user/export.php` segua l'unità dell'account: l'intestazione `units`, pesi delle serie, peso corporeo e circonferenze in lb e pollici per un account in `lb` e invariati per uno in `kg`, `lifetime_volume_kg` sempre in kg. Le conversioni in sé le controlla `units.sh`, nell'elenco sopra, contro una fixture generata dai moduli JS.
* `modules.sh` avvia un suo MySQL usa e getta e il backend e controlla i moduli facoltativi dell'account:
  * migrazione 42 (su un database con utenti, anche rilanciata: gli account esistenti ricevono `modules_chosen_at`, la seconda volta non cambia nulla);
  * `modules` e `modules_chosen` in `user/read.php` (un account nuovo si registra con tutti e cinque i moduli non attivi, uno esistente li ha tutti attivi);
  * `modules` e `modules_chosen` nella risposta di `user/login.php` e di `user/mobile_login.php`;
  * `user/update_settings.php` con un oggetto `modules` parziale (chiave sconosciuta o valore non booleano: 400 e nessuna modifica) e `modules_chosen: true`, che chiude la schermata «Cosa ti interessa?» (compare una volta sola, dopo la conferma dell'email; la data si scrive solo la prima volta; qualsiasi altro valore: 400);
  * le colonne dei moduli in `user/export.php`.

  Nessun endpoint è bloccato da un modulo: «non attivo» è solo visualizzazione.
* `group_visibility.sh` avvia un suo MySQL usa e getta e il backend e controlla la visibilità dell'account nei gruppi: migrazione 43 (anche rilanciata), `group_visibility` in `user/read.php` (i valori salvati) e `user/update_settings.php` (oggetto parziale, chiave sconosciuta o valore non booleano: 400 e nessuna modifica), e la classifica di `groups/read.php`. `visibility` è ciò che vede chi guarda (volume solo con gli allenamenti mostrati, streak e livello solo con il modulo Livelli attivo), una classifica che chi guarda non può vedere è vuota, le righe sono solo i membri che mostrano quel dato, un dato nascosto da chi guarda o dal membro è `null` nella riga e l'elenco dei membri non cambia.
* `home.sh` avvia un suo MySQL usa e getta e il backend e controlla il lato server della Home: migrazione 44 (anche rilanciata, su un database con utenti e allenamenti), il giorno di scheda salvato con l'allenamento (`workout/record_workout.php`: il giorno se tutti gli elementi indicano lo stesso e se è di una scheda dell'account, altrimenti `NULL`, mai un errore) e riletto con `day_id` e `day_name` da `workout_history/read.php` (entrambi `null` dopo l'eliminazione del giorno), i quattro campi in più di `workout_stats/dashboard.php` (`today`, `trained_today` e `week_days` in UTC, Europe/Rome, America/Los_Angeles e Asia/Tokyo, anche a cavallo di mezzanotte; `next_day`, il giorno dopo quello dell'ultimo allenamento, con il giro completo), lo stesso giorno come `next_day_id` in `workout/read_plans.php`, le preferenze di `user/read.php` e `user/update_settings.php` (`home_layout`, `module_offer`, `module_offer_answer`: valori validi e non validi) e l'export dei dati. `home_rules.sh` non ha bisogno di un database: controlla le regole pure di `backend/lib/home_rules.php`.
* `plates.sh` avvia un suo MySQL usa e getta e il backend e controlla i dati del calcolatore dei dischi: migrazione 46 (su un database con utenti, anche rilanciata e interrotta a metà), `focus_tools.plates`, `plate_setup` ed `exercise_bars` in `user/read.php` e `user/update_settings.php` (valori validi e non validi, ritorno ai predefiniti con `null`, `exercise_bars` ripulito quando si elimina un bilanciere personalizzato, mai scritto dalle preferenze), le scelte del bilanciere mandate con `workout/record_workout.php` (le voci non valide si ignorano e l'allenamento si salva lo stesso; un errore a metà annulla tutto, mappa compresa) e l'export dei dati. `plate_rules.sh` non ha bisogno di un database: controlla le regole pure di `backend/lib/plate_rules.php`.
* `sostituisci_allenamento_rollback.sh` avvia un suo MySQL usa e getta e controlla che un errore dopo la cancellazione lasci intatti il vecchio allenamento, le sue serie, i premi e i totali. `sostituisci_allenamento_concorrenza.sh` usa lo stesso setup dello script di rollback (un suo MySQL usa e getta) ma controlla tre cose su richieste dello stesso utente che si sovrappongono: lo snapshot (una sostituzione che aspetta il lock vede quello che l'altra richiesta ha appena confermato: pausa fra sessioni con XP, conteggio delle sessioni), la cancellazione concorrente (il vecchio allenamento lo cancella prima un'altra richiesta: `replaced_workout_id` è null e `workout_history/delete.php` risponde 404) e il deadlock (sostituzioni e salvataggi normali che scrivono la scelta del bilanciere rispondono tutti 201, senza errori «Deadlock» nel log del server PHP integrato, dove l'endpoint scrive i suoi errori).
* `correggi_serie.sh` avvia un suo MySQL usa e getta e il backend e controlla la correzione di una serie di un allenamento già salvato: `workout_history/update_set.php` (peso in kg, ripetizioni, tecnica; serie di un altro utente o che non esiste: 404; valori fuori limite: 400 con `invalid_weight`, `invalid_reps` o `invalid_technique`; una correzione identica a ciò che è salvato (anche rimandando un valore com'è stato salvato: `"05"` è `"5"`, una tecnica vuota o di soli spazi è nessuna) non scrive e non conta nel limite di frequenza, e nemmeno le richieste rifiutate ai controlli iniziali (400, 404); le serie di riscaldamento restano di riscaldamento e senza tecnica; due correzioni contemporanee della stessa serie contano il volume una volta; limite di frequenza `set_correct_user`), il tonnellaggio a vita che si sposta della differenza di volume della serie (mai sotto zero), punti, livelli, premi, streak e traguardi che restano come sono, e l'`id` di ogni serie in `workout_history/read.php`.

Gli account di prova sono sul piano Gratis: i test di shell che superano i limiti del piano Gratis o leggono il dashboard completo (`write_limits.sh`, `exercises_access.sh`, `recovery.sh`, `primary_muscle.sh`, `warmup_sets.sh`, `time_zone.sh`, `first_use.sh`) portano i loro account a Plus con SQL diretto e richiedono `DB_SQL_CMD` (comando che legge SQL da stdin sul database dell'istanza provata, come in `admin_tiers.sh`; vedi `tests/lib/tier.sh`).

### Blog (facoltativo)

Il motore PHP sta in `blog/`; gli articoli sono file Markdown in `blog/content/`, che non fanno parte del repository. Formato e test in locale in [`blog/content/README.md`](blog/content/README.md).

## Setup e aggiornamento del database

### Installazione pulita (repo scaricata da zero)

Importa `backend/database/gym_progress_tracker.sql` e basta. Contiene lo schema unificato completo: autenticazione (inclusi i token API mobile e il recupero password), schede, storico, serie relazionali, body stats, gamification (streak settimanale, XP, livelli, progressione per esercizio, achievement), gruppi, consensi dell'utente, rate limiting ed esercizi di base.

### Aggiornare un database esistente

Per aggiornare un database preesistente creato con le versioni precedenti, esegui:

* `backend/database/schema_alter_migrations.sql`: sezioni numerate e cumulative. Contiene gli `ALTER TABLE` (campi profilo utente e recupero, note, tecniche di intensità, gamification, timestamp cambio password, ultimo accesso, dati da Apple Salute / Health Connect, durata dell'allenamento, esercizi personali con stato di approvazione, ruolo admin), più i `CREATE TABLE IF NOT EXISTS` idempotenti per le tabelle introdotte dopo la release iniziale (cronologia/set, gamification, rate limiting, token API mobile, recupero password, consensi, gruppi). Ogni sezione va eseguita una volta sola: gli `ALTER` non sono idempotenti.

Quando un rilascio aggiunge una sezione, si aggiungono solo colonne e tabelle e si tolgono le vecchie in un rilascio successivo: così la versione precedente continua a funzionare con lo schema nuovo.

## Licenza

Il codice è distribuito con licenza [PolyForm Noncommercial 1.0.0](LICENSE.md):
puoi usarlo, studiarlo e modificarlo per scopi non commerciali.
Per usi commerciali contattami a info@liftindex.app.

## Autore

Andrea Costamagna
[GitHub](https://github.com/costaaaaa)

---

Se trovi utile questo progetto, lascia una ⭐ sulla repository!
