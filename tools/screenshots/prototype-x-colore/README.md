# PROTOTIPO, da buttare: colore della X «Chiudi» nelle finestre

Codice usa e getta: non va su `main`. Serve a rispondere a una domanda sola.

**Domanda.** Dopo #244 la X in testata è la stessa in tutte le finestre e ha il colore del testo. Nel selettore degli esercizi del Focus prima era grigia. Che colore deve avere?

| Versione | Che cos'è | Chiaro | Scuro |
|---|---|---|---|
| A | Come ora: colore del testo | `rgb(26, 24, 22)` | `rgb(255, 255, 255)` |
| B | Grigia come prima nel selettore (`action.active` di MUI) | `rgb(117, 117, 117)` | `rgb(255, 255, 255)`, uguale ad A |
| C | Grigio del testo secondario (`text.secondary` del tema) | `rgb(107, 102, 99)` | `rgb(160, 160, 162)` |

## Che cosa c'è

- `confronti/testate_light.png`, `confronti/testate_dark.png`: la testata di «Cambia esercizio» nelle tre versioni, dall'alto A, B, C.
- `shots/a`, `shots/b`, `shots/c`: quattro finestre per versione (selettore degli esercizi, tabella delle percentuali, «Elimina allenamento», codice dell'email), 390 px, chiaro e scuro, a densità 2.
- `colore-x-finestre.html`: le stesse schermate in una pagina sola, con il selettore A/B/C e chiaro/scuro in basso. Si apre con un doppio clic.

## Come è fatto

Scatti presi su `main` (b3b665e) con il kit `tools/screenshots` (dati finti, Chromium) e `shots.mjs.patch` applicata: la variante si sceglie con `X_VARIANT=a|b|c` e il colore si inietta con una regola CSS sulla X delle finestre, senza toccare `src/`. `testate.py` ritaglia e impila le testate, `galleria.py` costruisce la pagina.

## Che cosa non si vede da qui

Safari, un telefono vero, il testo al 200% e l'anello del fuoco. La X di «Condividi» (`ShareCardDialog`) non è tra gli scatti: oggi è grigia come la versione B.
