#!/usr/bin/env bash
#
# plates.sh — i dati del calcolatore dei dischi, lato server: migrazione 46 (le colonne gym_users.focus_tool_plates,
# plate_setup ed exercise_bars: su un database con utenti, rilanciata anche a metà), default degli account nuovi,
# focus_tools.plates, plate_setup ed exercise_bars in user/read.php e user/update_settings.php (valori validi e non
# validi, ritorno ai predefiniti, pulizia delle scelte che puntano a un bilanciere eliminato), le scelte del bilanciere
# salvate con l'allenamento (workout/record_workout.php; un errore a metà annulla tutto, mappa compresa) e
# user/export.php. Le prove sono in tests/plates_test.php; le
# regole pure sono in tests/plate_rules.sh.
#
#   tests/plates.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web), e chiama gli endpoint veri.
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS="$ROOT/backend/database/schema_alter_migrations.sql"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup pl

ok() { total=$((total + 1)); echo "  ✓ $1"; }
ko() { total=$((total + 1)); failed=$((failed + 1)); echo "  ✗ $1"; }
sql_value() { tm_sql -N -e "$1" 2>/dev/null; }
section_sql() { awk -v n=46 '/^-- [0-9]+\. /{ split($2, a, "."); cur = a[1] } cur == n' "$MIGRATIONS"; }
column_info() { sql_value "SELECT CONCAT(column_type, '/', is_nullable, '/', IFNULL(column_default, 'NULL')) FROM information_schema.columns WHERE table_schema = 'gym_progress_tracker' AND table_name = 'gym_users' AND column_name = '$1'"; }
columns_after() { sql_value "SELECT GROUP_CONCAT(column_name ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'gym_progress_tracker' AND table_name = 'gym_users' AND ordinal_position > (SELECT ordinal_position FROM information_schema.columns WHERE table_schema = 'gym_progress_tracker' AND table_name = 'gym_users' AND column_name = '$1')"; }
state_of() { sql_value "SELECT CONCAT(focus_tool_plates, '|', IFNULL(plate_setup, 'NULL'), '|', IFNULL(exercise_bars, 'NULL')) FROM gym_users WHERE username = '$1'"; }
COLUMNS="focus_tool_plates plate_setup exercise_bars"

echo "Migrazione 46 su un database con utenti esistenti"
# Torna allo stato prima della sezione 46
tm_sql -e "ALTER TABLE gym_users DROP COLUMN focus_tool_plates, DROP COLUMN plate_setup, DROP COLUMN exercise_bars" >/dev/null 2>&1
[[ -z "$(column_info focus_tool_plates)$(column_info plate_setup)$(column_info exercise_bars)" ]] && ok "(prova) le colonne non ci sono prima della sezione" || ko "(prova) le colonne non ci sono prima della sezione"
tm_sql -e "INSERT INTO gym_users (username, email, password, created_at) VALUES ('plold1', 'plold1@example.test', 'x', '2026-01-05 10:00:00')" \
    || tm_die "utente esistente non inserito"
[[ -n "$(section_sql)" ]] || tm_die "sezione 46 assente in $MIGRATIONS"
if section_sql | tm_sql >/dev/null 2>&1; then ok "la sezione 46 si applica"; else ko "la sezione 46 si applica"; fi
[[ "$(column_info focus_tool_plates)" == "tinyint(1)/NO/1" ]] && ok "focus_tool_plates: tinyint(1), NOT NULL, default 1" || ko "focus_tool_plates: tinyint(1), NOT NULL, default 1 ($(column_info focus_tool_plates))"
for c in plate_setup exercise_bars; do
    [[ "$(column_info $c)" == "json/YES/NULL" ]] && ok "$c: json, NULL" || ko "$c: json, NULL ($(column_info $c))"
done
[[ "$(columns_after focus_tool_suggested_weight | cut -d, -f1-3)" == "focus_tool_plates,plate_setup,exercise_bars" ]] \
    && ok "le colonne stanno subito dopo focus_tool_suggested_weight" || ko "le colonne stanno subito dopo focus_tool_suggested_weight"
[[ "$(state_of plold1)" == "1|NULL|NULL" ]] && ok "l'utente esistente: strumento acceso, nessuna preferenza" || ko "l'utente esistente: strumento acceso, nessuna preferenza ($(state_of plold1))"
tm_sql -e "INSERT INTO gym_users (username, email, password) VALUES ('plnew1', 'plnew1@example.test', 'x')" || tm_die "utente nuovo non inserito"
[[ "$(state_of plnew1)" == "1|NULL|NULL" ]] && ok "un account nuovo ha lo strumento acceso e nessuna preferenza (default)" || ko "un account nuovo ha lo strumento acceso e nessuna preferenza (default)"
tm_sql -e "UPDATE gym_users SET focus_tool_plates = 0, plate_setup = '{\"kg\": {\"plates\": [20]}}', exercise_bars = '{\"5\": \"ez\"}' WHERE username = 'plold1'" || tm_die "scelte non scritte"
if section_sql | tm_sql >/dev/null 2>&1; then ok "la sezione 46 si rilancia senza errori"; else ko "la sezione 46 si rilancia senza errori"; fi
[[ "$(state_of plold1)" == '0|{"kg": {"plates": [20]}}|{"5": "ez"}' ]] && ok "il rilancio non tocca le scelte già fatte" || ko "il rilancio non tocca le scelte già fatte ($(state_of plold1))"
# Sezione applicata a metà (una colonna sola): si completa senza toccare le altre
tm_sql -e "ALTER TABLE gym_users DROP COLUMN exercise_bars" >/dev/null 2>&1
if section_sql | tm_sql >/dev/null 2>&1; then ok "la sezione 46 si completa dopo una colonna mancante"; else ko "la sezione 46 si completa dopo una colonna mancante"; fi
[[ "$(column_info exercise_bars)" == "json/YES/NULL" ]] && ok "la colonna mancante è tornata" || ko "la colonna mancante è tornata"
[[ "$(state_of plold1)" == '0|{"kg": {"plates": [20]}}|NULL' ]] && ok "le altre colonne non sono cambiate" || ko "le altre colonne non sono cambiate ($(state_of plold1))"
tm_sql -e "DELETE FROM gym_users WHERE username IN ('plold1', 'plnew1')" || tm_die "utenti di prova non eliminati"

echo "Endpoint"
tm_php_phase plates_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
