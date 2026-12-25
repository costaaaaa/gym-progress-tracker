#!/usr/bin/env bash
#
# delete_account.sh — l'eliminazione dell'account (user/delete.php) distingue la password sbagliata dall'errore del
# database. Password sbagliata: 400 «Password non corretta» e un tentativo in più nel contatore della password. Password
# giusta ma DELETE che fallisce (un trigger sul database di prova): 500 con il testo di errore del server, contatore
# fermo, account e dati ancora presenti. Tolto il trigger, la stessa richiesta elimina l'account. Più User::deleteAccount()
# chiamata direttamente su un id mancante e su un utente che non c'è: lancia un'eccezione, non ritorna false.
# Le prove sono in tests/delete_account_test.php.
#
#   tests/delete_account.sh
#
# Avvia in Docker un MySQL usa e getta (tests/lib/throwaway_mysql.sh) e il backend con il server integrato di PHP
# (immagine web), e chiama l'endpoint vero con un token Bearer. Gli account di prova nascono nel database (nessuna
# registrazione).
#
# Richiede docker. Esce con 1 se un controllo fallisce, con 2 se la preparazione fallisce.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

source "$ROOT/tests/lib/throwaway_mysql.sh"
tm_setup da

tm_php_phase delete_account_test.php run

echo
echo "$total controlli, $failed falliti"
[[ "$failed" -eq 0 ]]
