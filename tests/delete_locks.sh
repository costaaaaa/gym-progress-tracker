#!/usr/bin/env bash
#
# delete_locks.sh — eliminare un account o una scheda prende i blocchi nell'ordine degli altri scrittori (utente,
# poi schede, poi giorni): le richieste contemporanee si mettono in fila invece di fallire con lo stallo 1213
# (Deadlock found). Otto casi con una connessione di prova che tiene aperta la prima operazione e l'endpoint vero che
# fa la seconda (eliminare due volte la stessa scheda, eliminare un giorno e l'account, l'account contro attivare una
# scheda, aggiungere giorni, eliminare una scheda e eliminare un giorno; attivare una scheda contro l'eliminazione
# dell'account e contro quella di una scheda), più eliminazioni della stessa scheda davvero contemporanee.
# Le prove sono in tests/delete_locks_test.php.
#
#   tests/delete_locks.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web, 4 processi), e chiama gli endpoint veri con un token Bearer. Gli account di prova nascono nel
# database (nessuna registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup dl

tm_php_phase delete_locks_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
