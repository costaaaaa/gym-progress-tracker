#!/usr/bin/env bash
#
# delete_locks.sh — eliminare un account o una scheda, e rinominare d'ufficio un utente o un gruppo segnalato, prendono i
# blocchi nell'ordine degli altri scrittori (utente, poi schede, poi giorni; l'utente o il gruppo prima della segnalazione):
# le richieste contemporanee si mettono in fila invece di fallire con lo stallo 1213 (Deadlock found). Dieci casi con una
# connessione di prova che tiene aperta la prima operazione e l'endpoint vero che fa la seconda (eliminare due volte la stessa
# scheda, eliminare un giorno e l'account, l'account contro attivare una scheda, aggiungere giorni, eliminare una scheda e
# eliminare un giorno; attivare una scheda contro l'eliminazione dell'account e contro quella di una scheda; rinominare un
# utente segnalato contro l'eliminazione del suo account; rinominare un gruppo segnalato contro l'eliminazione dell'account
# del suo proprietario), più le due rinomine senza concorrenza (utente: riuscita, già chiusa, nome preso, utente già eliminato;
# gruppo: riuscita, gruppo già eliminato), eliminazioni della stessa scheda davvero contemporanee e, in due richieste vere
# partite insieme, rinomina ed eliminazione dell'account (di solito la rinomina finisce prima, a volte trova l'account già
# eliminato: questo caso non prova in modo affidabile la concorrenza, controlla solo che finiscano in uno stato coerente).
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
