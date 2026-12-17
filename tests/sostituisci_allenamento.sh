#!/usr/bin/env bash
#
# sostituisci_allenamento.sh — controlla la sostituzione di un allenamento già salvato: record_workout.php con
# replaces_workout_id cancella il vecchio (togliendo quello che aveva dato) e salva il nuovo in una sola
# transazione. Le prove: il vecchio sparisce e XP, volume e sessioni sono quelli del nuovo soltanto (come
# un account che salva solo il nuovo), un id che non c'è o che è di un altro utente non cancella nulla e non si
# distingue dall'altro caso, un reinvio con la stessa idempotency_key non cancella né conta di nuovo, un id non
# valido dà 400. L'errore a metà della transazione non si provoca con le API: sta in
# tests/sostituisci_allenamento_rollback.sh (MySQL usa e getta con un trigger).
#
#   tests/sostituisci_allenamento.sh http://localhost:8080/backend/
#
# Registra account usa e getta (token Bearer come l'app mobile) e li cancella alla fine.
# Non va lanciato in produzione: crea account veri.
#
# Richiede curl e jq. Esce con 1 se un controllo fallisce.

set -uo pipefail

BASE="${1:?uso: $(basename "$0") <url del backend, es. http://localhost:8080/backend/>}"
[[ "$BASE" == */ ]] || BASE="$BASE/"

PASS='Prova!Sostituisci2026'
SUFFIX="$(date +%s | tail -c 7)$RANDOM"
fails=0
checks=0

ok() { checks=$((checks + 1)); printf '  \033[32m✓\033[0m %s\n' "$1"; }
ko() { checks=$((checks + 1)); fails=$((fails + 1)); printf '  \033[31m✗\033[0m %s\n' "$1"; [[ -n "${2:-}" ]] && printf '      %s\n' "$2"; }

call() { # metodo path token [json] → "status corpo"
    # mktemp e non /tmp/...$$: più chiamate partono insieme in background
    local method="$1" path="$2" token="$3" body="${4:-}" out
    out="$(mktemp)"
    local args=(-s -o "$out" -w '%{http_code}' -X "$method" -H 'Content-Type: application/json')
    [[ -n "$token" ]] && args+=(-H "Authorization: Bearer $token")
    [[ -n "$body" ]] && args+=(--data "$body")
    local status
    status="$(curl "${args[@]}" "$BASE$path")"
    printf '%s %s' "$status" "$(cat "$out")"
    rm -f "$out"
}

check() { # descrizione "risposta di call" filtro_jq (sul corpo; $status è il codice HTTP)
    local status="${2%% *}"
    if echo "${2#* }" | jq -e --argjson status "$status" "$3" >/dev/null 2>&1; then ok "$1"; else ko "$1" "ricevuto: ${2:0:300}"; fi
}

register_and_login() {
    local user="$1"
    call POST api/user/register.php "" "$(jq -nc --arg u "$user" --arg e "$user@example.com" --arg p "$PASS" --arg b "$(date -d '-30 years' +%Y-%m-%d)" \
        '{username:$u, email:$e, password:$p, birth_date:$b, gender:"O", accept_terms:true}')" >/dev/null
    call POST api/user/mobile_login.php "" "$(jq -nc --arg u "$user" --arg p "$PASS" '{username:$u, password:$p, device_info:"sostituisci_allenamento.sh"}')" \
        | cut -d' ' -f2- | jq -r '.token // empty'
}


U="$(register_and_login "soU$SUFFIX")"   # sostituisce
R="$(register_and_login "soR$SUFFIX")"   # riferimento: salva solo il nuovo
O="$(register_and_login "soO$SUFFIX")"   # un altro utente
D="$(register_and_login "soD$SUFFIX")"   # reinvii con la stessa chiave
[[ -n "$U" && -n "$R" && -n "$O" && -n "$D" ]] || { echo "registrazione o login falliti (limite di registrazioni per IP?)" >&2; exit 1; }

cleanup() {
    for t in "$U" "$R" "$O" "$D"; do
        call POST api/user/delete.php "$t" "$(jq -nc --arg p "$PASS" '{password:$p}')" >/dev/null
    done
    echo "Account di prova cancellati."
}
trap cleanup EXIT

CAT="$(call GET api/exercise/read_all.php "$U")"
E1="$(echo "${CAT#* }" | jq -r '.records[0].id')"

make_day() { # token → id di un giorno con 3 serie di E1 (scheda attiva: obiettivo di 1 giorno a settimana, quindi il 1° salvataggio dà streak 1)
    local plan day
    plan="$(call POST api/workout/create_plan.php "$1" '{"name":"Scheda sostituzione"}' | cut -d' ' -f2- | jq -r '.plan.id')"
    call POST api/workout/activate_plan.php "$1" "{\"plan_id\":$plan}" >/dev/null
    day="$(call POST api/workout/create_days.php "$1" "{\"plan_id\":$plan,\"days\":[{\"name\":\"Giorno 1\"}]}" | cut -d' ' -f2- | jq -r '.days[0].id')"
    call POST api/workout/add_exercise.php "$1" "{\"day_id\":$day,\"exercise_id\":$E1,\"planned_sets\":[{\"set_number\":1,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10},{\"set_number\":2,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10},{\"set_number\":3,\"kind\":\"working\",\"reps_min\":10,\"reps_max\":10}],\"rest\":60}" >/dev/null
    echo "$day"
}

# body giorno kind [chiave] [replaces]: iniziato 30 minuti fa (dà gli XP di sessione).
# kind a = 3 serie da 20 kg x 10 (600 kg), kind b = 4 serie da 30 kg x 8 (960 kg): il nuovo pesa di più, quindi
# a fine sostituzione un volume o un record che tenessero ancora qualcosa del vecchio si vedrebbero.
body() {
    local recs sets weight reps
    if [[ "$2" == a ]]; then sets=3 weight=20 reps=10; else sets=4 weight=30 reps=8; fi
    recs="$(jq -nc --argjson e "$E1" --argjson d "$1" --argjson n "$sets" --argjson w "$weight" --argjson r "$reps" \
        '[range(1;$n+1) | {exercise_id:$e, day_id:$d, set_number:., weight:$w, reps:$r}]')"
    jq -nc --argjson r "$recs" --arg s "$(date -u -d '-30 min' +%Y-%m-%dT%H:%M:%SZ)" --arg k "${3:-}" --arg x "${4:-}" \
        '{workout_records:$r, start_time:$s, duration_seconds:1500}
         + (if $k != "" then {idempotency_key:$k} else {} end)
         + (if $x != "" then {replaces_workout_id:($x | fromjson)} else {} end)'
}

history_ids() { call GET api/workout_history/read.php "$1" | cut -d' ' -f2- | jq -c '[.records[].id | tonumber] | sort'; }
profile() { call GET api/gamification/profile.php "$1" | cut -d' ' -f2- | jq -c '{total_xp:(.total_xp|tonumber), level:(.level|tonumber), lifetime_volume_kg:(.lifetime_volume_kg|tonumber), total_sessions:(.total_sessions|tonumber)}'; }
# I campi della risposta di un salvataggio che dicono cosa ha dato (non gli id)
counts() { echo "${1#* }" | jq -cS '{xp_gained, xp_session_awarded, xp_session_reason, session_volume_kg, total_sessions, current_streak_weeks, week_completed_now, new_longest, total_xp, level, leveled_up, unlocked: [.unlocked_achievements[].key]}'; }

DAY_U="$(make_day "$U")"; DAY_R="$(make_day "$R")"; DAY_O="$(make_day "$O")"; DAY_D="$(make_day "$D")"

echo "Sostituzione: A salvato, poi B con replaces_workout_id = A (utente U)"
RA="$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" a "sostA-$SUFFIX-0001")")"
check "A salvato (201)" "$RA" '$status == 201 and .success'
ID_A="$(echo "${RA#* }" | jq -r '.id')"
RB="$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" b "sostB-$SUFFIX-0001" "$ID_A")")"
check "B salvato (201) e la risposta dice quale allenamento ha sostituito" "$RB" \
    "\$status == 201 and .success and .replaced_workout_id == $ID_A and (.id | tostring) != \"$ID_A\" and .sets_saved == 4"
ID_B="$(echo "${RB#* }" | jq -r '.id')"
check "in storico c'è solo B" "200 {\"ids\": $(history_ids "$U")}" ".ids == [$ID_B]"
RREF="$(call POST api/workout/record_workout.php "$R" "$(body "$DAY_R" b "sostB-$SUFFIX-0002")")"
check "(riferimento) l'account che salva solo B: 201 e nessun replaced_workout_id" "$RREF" '$status == 201 and .success and (has("replaced_workout_id") | not)'
check "i conti della risposta di B sono quelli dell'account che salva solo B (XP, livello, volume, streak, premi)" \
    "200 $(jq -nc --argjson a "$(counts "$RB")" --argjson b "$(counts "$RREF")" '{same: ($a == $b), a: $a, b: $b}')" '.same'
check "XP, livello, volume a vita e sessioni sono quelli di B soltanto" "200 $(profile "$U")" \
    "(. == $(profile "$R")) and .lifetime_volume_kg == 960 and .total_sessions == 1"

echo "Il vecchio non c'è più (utente U)"
RN="$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" a "" 2147483000)")"
check "id inesistente: l'allenamento si salva lo stesso (201), replaced_workout_id null" "$RN" '$status == 201 and .success and .replaced_workout_id == null'
check "id appena cancellato (A): come inesistente" "$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" a "" "$ID_A")")" '$status == 201 and .success and .replaced_workout_id == null'
check "B è ancora in storico, con altri due allenamenti" "200 {\"n\": $(history_ids "$U" | jq 'length')}" '.n == 3'

echo "L'id è di un altro utente (utente O, utente U)"
RX="$(call POST api/workout/record_workout.php "$O" "$(body "$DAY_O" a "sostX-$SUFFIX-0001")")"
ID_X="$(echo "${RX#* }" | jq -r '.id')"
OBEFORE="$(profile "$O")"
RY="$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" b "sostY-$SUFFIX-0001" "$ID_X")")"
check "U: allenamento salvato (201), replaced_workout_id null come per un id inesistente" "$RY" '$status == 201 and .success and .replaced_workout_id == null'
check "l'allenamento di O è ancora lì" "200 {\"ids\": $(history_ids "$O")}" ".ids == [$ID_X]"
check "XP e volume di O non sono cambiati" "200 $(profile "$O")" ". == $OBEFORE"

echo "Stessa chiave inviata due volte (utente D)"
RDA="$(call POST api/workout/record_workout.php "$D" "$(body "$DAY_D" a "sostA-$SUFFIX-0003")")"
ID_DA="$(echo "${RDA#* }" | jq -r '.id')"
KEYD="sostB-$SUFFIX-0003"
RD1="$(call POST api/workout/record_workout.php "$D" "$(body "$DAY_D" b "$KEYD" "$ID_DA")")"
check "1° invio: salvato e A sostituito" "$RD1" "\$status == 201 and .success and .replaced_workout_id == $ID_DA"
ID_DB="$(echo "${RD1#* }" | jq -r '.id')"
PD1="$(profile "$D")"
RD2="$(call POST api/workout/record_workout.php "$D" "$(body "$DAY_D" b "$KEYD" "$ID_DA")")"
check "2° invio: «già salvato» con l'id del primo" "$RD2" "\$status == 200 and .success and .already_saved == true and (.id | tostring) == \"$ID_DB\""
check "un solo B, A cancellato una volta" "200 {\"ids\": $(history_ids "$D")}" ".ids == [$ID_DB]"
check "XP, volume e sessioni contati una volta" "200 $(profile "$D")" ". == $PD1 and .lifetime_volume_kg == 960 and .total_sessions == 1"
RDC="$(call POST api/workout/record_workout.php "$D" "$(body "$DAY_D" a "sostC-$SUFFIX-0003")")"
ID_DC="$(echo "${RDC#* }" | jq -r '.id')"
RD3="$(call POST api/workout/record_workout.php "$D" "$(body "$DAY_D" b "$KEYD" "$ID_DC")")"
check "reinvio con replaces_workout_id che ora punta a un altro allenamento: «già salvato»" "$RD3" '$status == 200 and .already_saved == true'
check "il reinvio non cancella quell'altro allenamento (la chiave si guarda prima)" "200 {\"ids\": $(history_ids "$D")}" ".ids == [$ID_DB, $ID_DC]"

echo "replaces_workout_id non valido (utente U)"
BEFORE_U="$(history_ids "$U")"
PBEFORE_U="$(profile "$U")"
for bad in 0 -1 '"abc"' '"12x"' 1.5 true '[]' '{}' 2147483648 '""'; do
    check "replaces_workout_id = $bad: 400, niente salvato" "$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" b "" "$bad")")" '$status == 400 and .success == false'
done
check "dopo i rifiuti lo storico e i conti di U non sono cambiati" "200 {\"ids\": $BEFORE_U, \"p\": $(profile "$U")}" ".ids == $BEFORE_U and .p == $PBEFORE_U"
check "id scritto come testo di cifre (\"$ID_B\"): valido, come per gli altri id" "$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" a "" "\"$ID_B\"")")" "\$status == 201 and .replaced_workout_id == $ID_B"
check "senza il campo, la risposta non cambia (nessun replaced_workout_id)" "$(call POST api/workout/record_workout.php "$U" "$(body "$DAY_U" a)")" '$status == 201 and .success and (has("replaced_workout_id") | not)'

echo
if [[ $fails -eq 0 ]]; then printf '\033[32mTutti i %d controlli passati.\033[0m\n' "$checks"; else printf '\033[31m%d controlli su %d falliti.\033[0m\n' "$fails" "$checks"; exit 1; fi
