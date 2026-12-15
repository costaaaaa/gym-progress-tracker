# Screenshot prima/dopo

Strumenti per dimostrare che una modifica non cambia nulla a schermo (es. un refactor di stile).
Si scattano le stesse pagine dalla build di riferimento (di solito `origin/main`, cartella `before`)
e dalla build modificata (cartella `after`), poi `compare.mjs` le confronta pixel per pixel.

Il kit è separato dall'app: ha un suo `package.json` e non tocca quello di `gym-progress-tracker`.

## Script

- `shots.mjs <cartella> [porta]`: 99 schermate, di cui 28 del Focus (le 5 del flusso, quelle con un giorno solo, vuoto o con i nomi lunghi, le 5 del peso suggerito, le 2 di Plus, le 2 con le serie fatte sotto i pallini, quella con il modulo di correzione aperto, le 3 della finestra «Dischi», le 5 della riga dei dischi, quella con il carico pensato e quella della finestra «Percentuali»), con 390 e 1440 px di larghezza e tema
  chiaro/scuro. Ogni schermata usa un contesto browser nuovo con orologio fisso
  (2026-10-23 10:00, Europe/Rome), `reducedMotion: reduce`, animazioni CSS azzerate, font pronti
  e rete ferma.
  Le API sono finte: ogni risposta del backend è in `fixtures` dentro `shots.mjs`, con dati inventati
  (dominio `example.com`, nomi `atleta_*`).
- `shots.mjs <cartella> <porta> <nomi>`: con un terzo parametro (nomi separati da virgola, es. `allenamenti-piani,focus-scelta-giorno`) scatta solo i flussi che producono quelle schermate (un flusso, come il Focus o l'editor dei piani, scatta tutte le sue immagini).
  Le schermate `allenamenti-piani-ricche*`, `allenamenti-piani-pagina-ricche*` e `focus-scelta-giorno-un-giorno|vuoto` usano schede con più giorni e giorni vuoti. `focus-scelta-giorno-nomi-lunghi` ha quattro giorni con nomi lunghi e quello più lungo («Giovedì · Dorso + Femorali + Bicipiti») scelto da «Inizia» nella pagina della scheda, come fa l'app: con un clic sull'etichetta nel Focus due giri della stessa build non coincidono al pixel.
- `SHOTS_WIDTHS=320,390` (variabile d'ambiente, anche dentro `docker run -e`): sostituisce le larghezze di base 390 e 1440; il nome dei file usa la larghezza scelta.
- `compare.mjs [A=before] [B=after]`: confronto con pixelmatch (soglia 0). Le differenze finiscono in `diff/`.
  Esce con 1 se c'è almeno una differenza o un file mancante.

Pagine (file `<nome>_<390|1440>_<light|dark>.png`): `landing` (ospite), `home`, `home-nuovo` (utente senza scheda né allenamenti), `progressi`, `progressi-nuovo` (un solo allenamento: ogni esercizio è "Nuovo"), `misure`, `misure-errore` (tab Corpo con la lettura fallita: l'errore e «Riprova»),
`volume` (tab Volume con il modulo Recupero attivo: la settimana e dodici muscoli: nove con serie, tre a zero, con recupero pronto, in recupero, affaticato o nessun dato), `volume-base` (la stessa con il modulo Recupero spento: solo la card della settimana), `progressi-esercizio` (pagina della panca: 12 sessioni con il carico che sale, grafico, record e cronologia),
`account` (l'elenco delle voci, con il livello in testata), `account-profilo`, `account-profilo-obiettivo`, `account-profilo-unita`, `account-profilo-email`, `account-profilo-nascita`, `account-profilo-tema`, `account-profilo-bilancieri` e `account-profilo-bilancieri-personalizzati` (la stessa pagina con la finestra dell'obiettivo settimanale, dell'unità di misura, dell'email, della data di nascita, del tema o di «Bilancieri e dischi» aperta; l'ultima con dischi e bilancieri personalizzati), `account-moduli`, `account-dati`, `account-sicurezza`, `livelli`, `gruppi`, `gruppo-dettaglio`, `allenamenti-piani` (elenco compatto, con la riga «Tutti gli esercizi» in fondo),
`allenamenti-piani-ricche` (elenco con più schede), `allenamenti-piani-pagina` (pagina di una scheda attiva in lettura, con «Inizia»),
`allenamenti-piani-pagina-non-attiva` (con «Rendi attiva»), `allenamenti-piani-pagina-ricche` (giorni con più di 4 esercizi, giorno vuoto),
`allenamenti-piani-pagina-ricche-modifica` (la stessa in modifica), `allenamenti-piani-giorni` (pagina in modifica con tutti i comandi),
`allenamenti-piani-aggiungi-compatto`, `allenamenti-piani-aggiungi-lista`,
`allenamenti-piani-modifica-lista`, `allenamenti-esercizi` (pagina «Tutti gli esercizi», 13 esercizi con gli attrezzi e uno personale in revisione), `allenamenti-esercizi-cerca` (con «squat» cercato),
`allenamenti-cronologia` (elenco con due mesi: un allenamento con giorno della scheda e record, uno senza giorno, uno senza durata),
`storico-allenamento` (pagina di un allenamento), `storico-allenamento-elimina` (la stessa con la conferma aperta), `storico-correggi-serie` (la stessa con il modulo di correzione aperto sulla prima serie della panca),
`storico-calendario` (vista «Calendario»: ottobre con tre giorni allenati e il 22 scelto, col suo allenamento), `storico-calendario-vuoto` (il giorno scelto, oggi, senza allenamenti), `admin` (utente con `is_admin`),
`focus-scelta-giorno`, `focus-scelta-giorno-nomi-lunghi`, `focus-scelta-giorno-un-giorno` (scheda con un solo giorno, già scelto), `focus-scelta-giorno-vuoto` (un solo giorno senza esercizi), `focus-allenamento`, `focus-recupero`, `focus-riscaldamento`, `focus-riepilogo`,
`focus-peso-suggerito-sali`, `focus-peso-suggerito-resta` e `focus-peso-suggerito-scatto` (la riga del peso suggerito nei tre casi: «↑ +2,5 kg rispetto all'ultima volta», «= Stesso peso dell'ultima volta» sulla panca, «↑ Sali di uno scatto» sulle croci alla macchina; scheda `plans: 'suggerito'`, utente `suggerito`; sulla panca, a bilanciere, la riga è quella dei dischi: «Per lato 20 · 1,25 · = Stesso peso dell'ultima volta»), `focus-peso-suggerito-cambiato` (il peso scritto è 60 e il suggerito 57,5: «Per lato 20 · Usa 57,5 kg»), `focus-peso-suggerito-meno-serie` (la finestra «Dischi» sul rematore, con la sezione «Perché 50 kg»: la scheda ha più serie dell'ultima volta),
`focus-dischi-riga-suggerito` (la panca da 57,5 kg: «Per lato 15 · 2,5 · 1,25 · ↑ +2,5 kg»), `focus-dischi-riga-usa` (peso scritto 187,5, «Per lato 4×20 · 2,5 · 1,25 · Usa 57,5 kg»; a 320 px va a capo e si vede dove resta il «·»), `focus-dischi-riga-manca` (101 kg: «manca 1 kg»), `focus-dischi-perche` (la finestra «Dischi» con la sezione «Perché 57,5 kg» e «Non suggerire più») e `focus-dischi-recupero` (dopo la prima serie a 67,5 kg: «Togli 2,5 · resta 20 · 1,25 per lato»; stessa scheda e stesso utente del peso suggerito), `focus-dischi-carico-pensato` (la finestra «Dischi» aperta dalla riga sulla prima serie della panca, con i pesi previsti 100, 90 e 90 kg: «20 · 15 · 5» e la riga «Dischi scelti per cambiarne meno tra una serie e l'altra.»; scheda `plans: 'carico-pensato'`, utente `carico-pensato`), `focus-dischi-100`, `focus-dischi-101` e `focus-dischi-editor` (la finestra «Dischi» aperta dal menu «⋯» sulla panca con 100 kg, con 101 kg («manca 1 kg»), e la finestra «Bilancieri e dischi» aperta da lì; scheda `plans: 'suggerito'`), `focus-percentuali` (la finestra «Percentuali» aperta dal menu «⋯» sulla panca, a bilanciere: il 1RM stimato in cima e nove righe a passi di 2,5 kg; scheda `plans: 'suggerito'`, utente `suggerito`) e `progressi-percentuali` (la stessa tabella aperta dal bottone «Percentuali» nella pagina della panca in Progressi, a passi di 2,5 kg perché il catalogo ha gli attrezzi (`catalog: 'completo'`); utente `progressi`), `focus-serie-fatte` (peso e ripetizioni sotto i pallini: cinque serie allenanti, tre fatte con pesi diversi, una col decimale, una saltata, la quinta in corso; scheda `plans: 'serie-fatte'`), `focus-serie-fatte-molte` (due serie di riscaldamento e otto allenanti, tutte fatte tranne l'ultima, con un peso a tre cifre e il decimale; scheda `plans: 'serie-fatte-molte'`) e `focus-serie-fatte-correggi` (la finestra «Serie fatte» con il modulo di correzione aperto sulla prima serie),
`email-striscia` (home con la striscia «Conferma la tua email», 5 giorni alla scadenza), `email-blocco` (home con la schermata di blocco, scadenza passata),
`email-account-da-confermare`, `email-account-confermata` e `email-account-cambio-in-attesa` (la pagina «Profilo e preferenze» con la riga «Email» nei tre stati),
`email-dialogo-conferma` (la finestra del codice, aperta dal promemoria in home) ed `email-dialogo-cambia-indirizzo` (la finestra «Cambia indirizzo email», aperta dalla riga «Email»).

Piano Gratis (account finto con `tier: free`, tetti di 2 schede e 4 giorni, risposta `dashboard` ridotta):
`home-gratis`, `volume-gratis` (tab Volume con le righe con lucchetto), `allenamenti-piani-sola-lettura-schede` (elenco con l'avviso), `allenamenti-piani-sola-lettura-giorni` (pagina in modifica con l'avviso),
`allenamenti-piani-limite`, `allenamenti-piani-nuova-gratis`, `allenamenti-piani-elimina-giorno` (dialog aperto dalla pagina),
`focus-plus-allenamento`, `focus-plus-dialogo`. Tutte le altre pagine usano un account senza tetti
(`tier: pro`, `dashboard` completo). Per scattare solo le nuove: terzo parametro con i loro nomi e cartella `after-gratis`.

Barra di navigazione: `barra-ventaglio-2` (senza modulo Misure: due voci), `barra-ventaglio-3` (tre voci),
`barra-ventaglio-riprendi` (con un allenamento in corso: «Riprendi»), tutte con il bottone centrale aperto e
solo sotto i 900 px; `barra-desktop-menu` (menu «Altre azioni» del bottone diviso, solo 1440). Le pagine
Schede, Storico e Progressi stanno su `/schede`, `/storico` e `/progressi` (tab con `?tab=progress|volume|body`); la pagina di una scheda su `/schede/<id>`, quella di un allenamento su `/storico/<id>`, quella di un esercizio su `/progressi/esercizi/<id>`.

## Prerequisiti

- Node.js e Docker.
- Le versioni di Playwright devono coincidere: il pacchetto npm e l'immagine docker sono entrambi `1.64.1`.
  Installazione una volta sola, nella cartella del kit:

  ```bash
  cd tools/screenshots && npm ci
  ```

- Immagine del browser (da non rimuovere, serve a ogni giro):
  `mcr.microsoft.com/playwright:v1.64.1-noble`

## Comandi

Sostituire `<repo>` con la cartella del repo e `<porta>` con una porta libera. Nell'esempio:
`before` è `origin/main`, `after` è il branch da verificare.

```bash
# 1. build e preview della versione di riferimento (before)
cd <repo-main> && npm ci && npm run build
nohup ./node_modules/.bin/vite preview --strictPort --port <porta> > <repo>/tools/screenshots/vite-<porta>.log 2>&1 &
echo $! > <repo>/tools/screenshots/vite-<porta>.pid

# 2. screenshot (cartella e porta come parametri)
cd <repo>/tools/screenshots && docker run --rm --network host --ipc=host \
  --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/shots -w /shots \
  mcr.microsoft.com/playwright:v1.64.1-noble node shots.mjs before <porta>

# 3. fermare il preview (PID salvato in file)
kill "$(cat <repo>/tools/screenshots/vite-<porta>.pid)"
```

Per il dopo: stesso procedimento sul worktree del branch, con cartella `after`. Porta: vedi sotto.

Confronto:

```bash
cd tools/screenshots && node compare.mjs before after
```

Lo script stampa una riga per immagine (`identica` oppure `N pixel diversi`) e un riepilogo finale.
Il codice di uscita è 0 solo se tutte le immagini coincidono.

## Controllo di determinismo

Prima di fidarsi del confronto, verificare che lo stesso codice dia le stesse immagini:
lanciare due volte `shots.mjs` sulla stessa build (cartelle `before` e `before-bis`), poi:

```bash
node compare.mjs before before-bis    # deve dare 0 differenze
```

## Porta e link di invito

Nella pagina `gruppo-dettaglio` il link di invito contiene l'indirizzo del server (host e porta).
Se "before" e "after" girano su porte diverse, quell'immagine risulta diversa per un motivo che
non è il codice. Per questo: servire una build alla volta sulla stessa porta, fare lo screenshot,
fermarla, poi servire l'altra build sulla stessa porta e rifare lo screenshot.

## Avvisi ed errori

- Lo script stampa "Pagine NON riuscite" con il motivo ed esce con 1. Un'immagine mancante non viene
  salvata: non va confrontata come se fosse valida.
- Gli "Avvisi" sono errori di console e testo sospetto (es. "errore nel caricamento"). Vanno letti:
  indicano una pagina con dati finti incompleti, anche se non sempre bloccano.
- Lo spinner di attesa esclude le barre di avanzamento determinate (`aria-valuenow`), che restano visibili
  di proposito. Se una pagina resta bloccata, lo script riporta quale elemento è ancora in caricamento.

## Quando cambia la forma dei dati

Se una pagina cambia la struttura della risposta del backend, aggiornare la fixture corrispondente in
`shots.mjs` (chiave `fixtures`, testo che contiene il percorso dell'endpoint). Una fixture incompleta
produce errori tipo `Cannot read properties of undefined`, che lo script riporta tra le pagine non riuscite.
Le fixture devono restare inventate: niente email, nomi o gruppi reali.

## Pulizia

Le cartelle delle immagini (`before/`, `before-bis/`, `after/`, `diff/`) e i log sono ignorati da git
(`.gitignore` locale). Non committarle: le immagini si ricreano in pochi minuti.
