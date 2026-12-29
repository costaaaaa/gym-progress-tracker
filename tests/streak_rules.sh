#!/usr/bin/env bash
#
# streak_rules.sh — controlla lo streak reversibile: settimane che si chiudono e si riaprono
# con salvataggi, cancellazioni e cambi di data.
#
#   tests/streak_rules.sh http://localhost:8080/backend/
#
# Ogni utente ha una scheda attiva di tre giorni, creata con i tre giorni subito: l'obiettivo automatico
# resta 3 allenamenti a settimana e non cambia mai (con una scheda di un giorno la prima scheda sarebbe
# una discesa da 3 a 1, e le settimane passate varrebbero 3). Una settimana si chiude con 3 allenamenti.
# Le settimane passate si costruiscono spostando allenamenti di 7×k giorni (k ≤ 4, dentro i 30
# giorni ammessi da update_date), tre per settimana: i primi due non la chiudono, il terzo sì. Verso la
# fine l'utente A toglie un giorno alla scheda (obiettivo di oggi 2): le settimane passate valgono ancora 3.
# Registra account usa e getta (token Bearer come l'app mobile)
# e li cancella alla fine. Non va lanciato in produzione: crea account veri.
#
# Richiede curl e jq. Esce con 1 se un controllo fallisce.

set -uo pipefail

BASE="${1:?uso: $(basename "$0") <url del backend, es. http://localhost:8080/backend/>}"
[[ "$BASE" == */ ]] || BASE="$BASE/"

PASS='Prova!Streak2026'
SUFFIX="$(date +%s | tail -c 7)$RANDOM"
fails=0
checks=0

ok() { checks=$((checks + 1)); printf '  \033[32m✓\033[0m %s\n' "$1"; }
ko() { checks=$((checks + 1)); fails=$((fails + 1)); printf '  \033[31m✗\033[0m %s\n' "$1"; [[ -n "${2:-}" ]] && printf '      %s\n' "$2"; }

call() { # metodo path token [json] → "status corpo"
    local method="$1" path="$2" token="$3" body="${4:-}"
    local out status
    out="$(mktemp)" # una per chiamata: le chiamate in parallelo condividono $$
    local args=(-s -o "$out" -w '%{http_code}' -X "$method" -H 'Content-Type: application/json')
    [[ -n "$token" ]] && args+=(-H "Authorization: Bearer $token")
    [[ -n "$body" ]] && args+=(--data "$body")
    status="$(curl "${args[@]}" "$BASE$path")"
    printf '%s %s' "$status" "$(cat "$out")"
    rm -f "$out"
}

check() { # descrizione "risposta di call" filtro_jq (sul corpo; $status = codice HTTP)
    local status="${2%% *}"
    if echo "${2#* }" | jq -e --argjson status "$status" "$3" >/dev/null 2>&1; then ok "$1"; else ko "$1" "ricevuto: ${2:0:300}"; fi
}

register_and_login() {
    local user="$1"
    call POST api/user/register.php "" "$(jq -nc --arg u "$user" --arg e "$user@example.com" --arg p "$PASS" --arg b "$(date -d '-30 years' +%Y-%m-%d)" \
        '{username:$u, email:$e, password:$p, birth_date:$b, gender:"O", accept_terms:true}')" >/dev/null
    call POST api/user/mobile_login.php "" "$(jq -nc --arg u "$user" --arg p "$PASS" '{username:$u, password:$p, device_info:"streak_rules.sh"}')" \
        | cut -d' ' -f2- | jq -r '.token // empty'
}

A="$(register_and_login "stA$SUFFIX")"
B="$(register_and_login "stB$SUFFIX")"
[[ -n "$A" && -n "$B" ]] || { echo "registrazione o login falliti (limite di registrazioni per IP?)" >&2; exit 1; }

cleanup() {
    for t in "$A" "$B"; do
        call POST api/user/delete.php "$t" "$(jq -nc --arg p "$PASS" '{password:$p}')" >/dev/null
    done
    echo "Account di prova cancellati."
}
trap cleanup EXIT

E1="$(call GET api/exercise/read_all.php "$A" | cut -d' ' -f2- | jq -r '.records[0].id')"

make_day() { # token → "id1 id2 id3": i tre giorni della scheda attiva (obiettivo 3); il primo ha 3 serie di E1
    local t="$1" plan days day
    plan="$(call POST api/workout/create_plan.php "$t" '{"name":"Scheda streak"}' | cut -d' ' -f2- | jq -r '.plan.id')"
    call POST api/workout/activate_plan.php "$t" "{\"plan_id\":$plan}" >/dev/null
    days="$(call POST api/workout/create_days.php "$t" "{\"plan_id\":$plan,\"days\":[{\"name\":\"Giorno 1\"},{\"name\":\"Giorno 2\"},{\"name\":\"Giorno 3\"}]}" | cut -d' ' -f2- | jq -r '[.days[].id] | join(" ")')"
    day="${days%% *}"
    call POST api/workout/add_exercise.php "$t" "{\"day_id\":$day,\"exercise_id\":$E1,\"planned_sets\":[{\"set_number\":1,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10},{\"set_number\":2,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10},{\"set_number\":3,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10}],\"rest\":60}" >/dev/null
    echo "$days"
}

save() { # token giorno → risposta di record_workout (3 serie da 20 kg, iniziato 25 minuti fa)
    local recs
    recs="$(jq -nc --argjson e "$E1" --argjson d "$2" '[range(1;4) | {exercise_id:$e, day_id:$d, set_number:., weight:20, reps:10}]')"
    call POST api/workout/record_workout.php "$1" "$(jq -nc --argjson r "$recs" --arg s "$(date -u -d '-25 min' +%Y-%m-%dT%H:%M:%SZ)" '{workout_records:$r, start_time:$s}')"
}
save_backdated() { # token giorno data → salvataggio ripreso in ritardo su quella data (come la bozza del Focus)
    local recs
    recs="$(jq -nc --argjson e "$E1" --argjson d "$2" '[range(1;4) | {exercise_id:$e, day_id:$d, set_number:., weight:20, reps:10}]')"
    call POST api/workout/record_workout.php "$1" "$(jq -nc --argjson r "$recs" --arg s "$3T10:00:00" --arg e "$3T10:40:00" '{workout_records:$r, start_time:$s, ended_at:$e, backdated:true}')"
}
saved_id() { echo "${1#* }" | jq -r '.id'; }
weeks_ago() { date -d "-$((7 * $1)) days" +%Y-%m-%d; }
move() { # token id settimane_fa [preview] → risposta di update_date
    call POST api/workout_history/update_date.php "$1" "$(jq -nc --argjson id "$2" --arg d "$(weeks_ago "$3")" --argjson p "${4:-false}" '{id:$id, new_date:$d, preview:$p}')"
}
streak() { call GET api/gamification/streak.php "$1" | cut -d' ' -f2- | jq -r '.current_streak_weeks'; }
total_xp() { call GET api/gamification/profile.php "$1" | cut -d' ' -f2- | jq -r '.total_xp'; }
expect() { # descrizione valore atteso
    [[ "$2" == "$3" ]] && ok "$1" || ko "$1" "atteso $3, ricevuto $2"
}

# fill_week token giorno settimane_fa n [già_presenti]: salva n allenamenti oggi e li sposta alla settimana di
# $2 settimane fa, che ne ha già [già_presenti] (0 se manca): 3 in tutto la chiudono. Non è chiamabile in una
# sottoshell: imposta gli ID in FW_IDS, la risposta dello spostamento che la chiude (o dell'ultimo) in FW_LAST
# e gli XP prima di quello spostamento in FW_XP. Ogni spostamento che non la chiude si controlla qui (+0 XP), anche l'ultimo se nessuno la chiude; quello che la
# chiude lo controlla chi chiama
FW_IDS=(); FW_LAST=""; FW_XP=""
fill_week() {
    local t="$1" day="$2" k="$3" n="$4" have="${5:-0}" i id r closes bad=0
    closes=$((2 - have)) # indice (da 0) dello spostamento che porta la settimana a 3
    FW_IDS=(); FW_LAST=""; FW_XP=""
    for ((i = 0; i < n; i++)); do
        id="$(saved_id "$(save "$t" "$day")")"
        FW_IDS+=("$id")
        if ((i == closes || i == n - 1 && closes >= n)); then FW_XP="$(total_xp "$t")"; fi
        r="$(move "$t" "$id" "$k")"
        if ((i == n - 1 && closes >= n)); then FW_LAST="$r"; fi
        if ((i == closes)); then FW_LAST="$r"
        elif ! echo "${r#* }" | jq -e '.xp_delta == 0' >/dev/null 2>&1; then bad=1; fi
    done
    [[ $bad == 0 ]] && ok "$k settimane fa: gli allenamenti che non la portano a 3 non cambiano gli XP" \
        || ko "$k settimane fa: gli allenamenti che non la portano a 3 non cambiano gli XP" "uno spostamento ha cambiato gli XP"
}

echo "Settimane passate che si chiudono (utente A, obiettivo 3)"
read -r DAY_A DAY_A2 DAY_A3 <<<"$(make_day "$A")"
R="$(save "$A" "$DAY_A")"
check "1° salvataggio: la settimana corrente non è chiusa (1 su 3)" "$R" '(.week_completed_now | not)'
R="$(save "$A" "$DAY_A")"
check "2° salvataggio: ancora no" "$R" '(.week_completed_now | not)'
check "3° salvataggio: chiude la settimana corrente, streak 1" "$(save "$A" "$DAY_A")" '.week_completed_now and .current_streak_weeks == 1'
fill_week "$A" "$DAY_A" 1 3
WK1=("${FW_IDS[@]}")
check "il 3° allenamento spostato alla settimana scorsa la chiude: +30" "$FW_LAST" '.success and .xp_delta == 30'
expect "lo streak si riattacca: 2 settimane" "$(streak "$A")" 2
expect "la settimana chiusa dà 30 XP" "$(total_xp "$A")" "$((FW_XP + 30))"
fill_week "$A" "$DAY_A" 3 3
WK3=("${FW_IDS[@]}")
check "3 settimane fa: chiusa a parte, +30" "$FW_LAST" '.xp_delta == 30 and .streak_before == 2 and .streak_after == 2'
fill_week "$A" "$DAY_A" 2 3
WK2=("${FW_IDS[@]}")
check "2 settimane fa riempie il buco: streak 4, sblocca streak_4" "$FW_LAST" \
    '.xp_delta == 30 and .streak_after == 4 and (.achievements_unlocked | index("streak_4") != null)'
expect "streak.php conferma 4 settimane" "$(streak "$A")" 4
check "streak_4 risulta sbloccato nel profilo" "$(call GET api/gamification/profile.php "$A")" \
    '[.achievements[] | select(.key == "streak_4")][0].locked == false'

echo "Cancellare riapre la settimana (utente A, settimane 0..-3 chiuse)"
W2="${WK2[2]}"
XP1="$(total_xp "$A")"
check "anteprima: −30, streak da 4 a 2, perde streak_4" "$(call POST api/workout_history/delete.php "$A" "{\"id\":$W2,\"preview\":true}")" \
    '.preview and .xp_removed == 30 and .streak_before == 4 and .streak_after == 2 and (.achievements_removed | index("streak_4") != null)'
expect "l'anteprima non cambia lo streak" "$(streak "$A")" 4
check "cancellare un allenamento di 2 settimane fa (da 3 a 2) riapre la settimana" "$(call POST api/workout_history/delete.php "$A" "{\"id\":$W2}")" \
    '.success and .xp_removed == 30 and .streak_after == 2'
expect "streak spezzato: 2 settimane" "$(streak "$A")" 2
expect "tolti i 30 XP della settimana" "$(total_xp "$A")" "$((XP1 - 30))"
check "streak_4 non è più sbloccato" "$(call GET api/gamification/profile.php "$A")" \
    '[.achievements[] | select(.key == "streak_4")][0].locked == true'

echo "Spostamenti fra settimane (utente A, settimane 0, -1, -3 chiuse, -2 con 2 allenamenti)"
check "spostare dentro la stessa settimana non cambia nulla" "$(move "$A" "${WK1[0]}" 1)" '.xp_delta == 0 and .streak_before == 2 and .streak_after == 2'
check "da 3 a 2 settimane fa: riapre una, chiude l'altra (XP netti 0), streak 3" "$(move "$A" "${WK3[0]}" 2)" \
    '.xp_delta == 0 and .streak_before == 2 and .streak_after == 3'

echo "Salvataggio retroattivo (utente A)"
check "cancellare un allenamento della settimana scorsa (da 3 a 2) spezza lo streak" "$(call POST api/workout_history/delete.php "$A" "{\"id\":${WK1[0]}}")" '.streak_after == 1'
check "un salvataggio ripreso in ritardo nella settimana scorsa la richiude: +30, streak 3" "$(save_backdated "$A" "$DAY_A" "$(weeks_ago 1)")" \
    '.week_completed_now and .current_streak_weeks == 3 and .xp_gained >= 30'

echo "Limiti del cambio data (utente A)"
W5="$(saved_id "$(save "$A" "$DAY_A")")"
check "destinazione oltre 30 giorni (5 settimane fa): 400" "$(move "$A" "$W5" 5)" '$status == 400 and .success == false and .code == "target_too_old"'
check "data nel futuro: 400 future_date" \
    "$(call POST api/workout_history/update_date.php "$A" "{\"id\":$W5,\"new_date\":\"$(date -d '+2 days' +%Y-%m-%d)\"}")" '$status == 400 and .code == "future_date"'
check "data illeggibile: 400 invalid_date" \
    "$(call POST api/workout_history/update_date.php "$A" "{\"id\":$W5,\"new_date\":\"non-una-data\"}")" '$status == 400 and .code == "invalid_date"'
check "allenamento inesistente: 404 not_found" "$(move "$A" 999999999 1)" '$status == 404 and .code == "not_found"'
check "dati mancanti: 400 missing_data" "$(call POST api/workout_history/update_date.php "$A" "{\"id\":$W5}")" '$status == 400 and .code == "missing_data"'
check "destinazione a 30 giorni: si accetta" \
    "$(call POST api/workout_history/update_date.php "$A" "{\"id\":$W5,\"new_date\":\"$(date -d '-30 days' +%Y-%m-%d)\"}")" '$status == 200'
move "$A" "$W5" 4 >/dev/null # −30 giorni cade nella settimana −5 di lunedì e martedì: 28 giorni è sempre la −4
fill_week "$A" "$DAY_A" 4 2 1 # con quello di prima sono 3: la settimana -4 si chiude

echo "Anteprima del cambio data (utente A, settimane 0..-2 e -4 chiuse, -3 con 2 allenamenti)"
W6="$(saved_id "$(save "$A" "$DAY_A")")"
W6_DATE="$(call GET api/workout_history/read.php "$A" | cut -d' ' -f2- | jq -r "[.records[] | select(.id == $W6)][0].date")"
XP2="$(total_xp "$A")"
check "anteprima: 3 settimane fa riempie il buco, +30, streak da 3 a 5, sblocca streak_4" "$(move "$A" "$W6" 3 true)" \
    '.preview and .xp_delta == 30 and .streak_before == 3 and .streak_after == 5 and (.achievements_unlocked | index("streak_4") != null)'
expect "l'anteprima non cambia lo streak" "$(streak "$A")" 3
expect "l'anteprima non cambia gli XP" "$(total_xp "$A")" "$XP2"
check "l'anteprima non sposta l'allenamento" "$(call GET api/workout_history/read.php "$A")" \
    "[.records[] | select(.id == $W6)][0].date | . != null and . == \"$W6_DATE\""

echo "Le settimane passate tengono il loro obiettivo (utente A)"
check "senza un giorno la scheda ne ha 2: obiettivo 2" "$(call POST api/workout/delete_day.php "$A" "{\"day_id\":$DAY_A3}")" '$status == 200 and .success'
expect "la discesa vale subito: obiettivo di oggi 2" "$(call GET api/gamification/streak.php "$A" | cut -d' ' -f2- | jq -r '.this_week.goal')" 2
check "la settimana scorsa valeva 3: con 2 allenamenti si riapre (con l'obiettivo di oggi, 2, resterebbe chiusa)" \
    "$(call POST api/workout_history/delete.php "$A" "{\"id\":${WK1[1]}}")" '.success and .xp_removed == 30 and .streak_before == 3 and .streak_after == 1'

echo "Spostamenti contemporanei dello stesso allenamento (utente B)"
read -r DAY_B _ <<<"$(make_day "$B")"
for _ in 1 2 3; do save "$B" "$DAY_B" >/dev/null; done # la settimana corrente si chiude con 3
fill_week "$B" "$DAY_B" 1 2
fill_week "$B" "$DAY_B" 2 2
fill_week "$B" "$DAY_B" 3 2 # le settimane -1, -2 e -3 hanno 2 allenamenti: con quello che si sposta se ne chiude una
WB="$(saved_id "$(save "$B" "$DAY_B")")"
move "$B" "$WB" 1 >/dev/null
XPB="$(total_xp "$B")"
drift=""
errors=0
R1="$(mktemp)"; R2="$(mktemp)"
for _ in $(seq 10); do # una coppia che si sovrappone male può essere riassorbita dalla successiva: si controlla ogni volta
    move "$B" "$WB" 1 >"$R1" & move "$B" "$WB" 2 >"$R2" & wait
    errors=$((errors + $(cut -c1 "$R1" "$R2" | grep -c 5)))
    xp="$(total_xp "$B")"
    [[ "$xp" == "$XPB" ]] || drift+=" $xp"
done
move "$B" "$WB" 3 >/dev/null
expect "10 coppie di spostamenti in parallelo: nessun 5xx" "$errors" 0
expect "10 coppie di spostamenti in parallelo: XP invariati dopo ogni coppia" "${drift:- nessuno scarto}" " nessuno scarto"
expect "poi a 3 settimane fa: XP invariati" "$(total_xp "$B")" "$XPB"
expect "restano chiuse solo la settimana corrente e quella dell'allenamento: lo streak è 1" "$(streak "$B")" 1

echo "Cancellazioni contemporanee dello stesso allenamento (utente B)"
WD="$(saved_id "$(save "$B" "$DAY_B")")"
move "$B" "$WD" 1 >/dev/null # con i 2 della settimana scorsa sono 3: la chiude
XPD="$(total_xp "$B")"
LOST="$(call POST api/workout_history/delete.php "$B" "{\"id\":$WD,\"preview\":true}" | cut -d' ' -f2- | jq -r '.xp_removed')"
call POST api/workout_history/delete.php "$B" "{\"id\":$WD}" >"$R1" & call POST api/workout_history/delete.php "$B" "{\"id\":$WD}" >"$R2" & wait
expect "due cancellazioni in parallelo: nessun 5xx" "$(cut -c1 "$R1" "$R2" | grep -c 5)" 0
rm -f "$R1" "$R2"
expect "XP tolti una volta sola ($LOST)" "$(total_xp "$B")" "$((XPD - LOST))"

echo
if [[ $fails -eq 0 ]]; then
    printf '\033[32mTutti i %d controlli passati.\033[0m\n' "$checks"
else
    printf '\033[31m%d controlli falliti su %d.\033[0m\n' "$fails" "$checks"
    exit 1
fi
