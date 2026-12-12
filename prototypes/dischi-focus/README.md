# Prototipo: dischi e peso suggerito in Focus (#149)

Prototipo usa e getta, servito a scegliere l'aspetto. Questo branch non si unisce a `main`: il codice vero va riscritto nelle PR della issue #149 e della issue sul suggerimento del peso.

## Cosa c'è

- `src.html`: la schermata della serie, il recupero e la finestra «Dischi» in un solo file. Lo stato sta nell'hash dell'indirizzo (`s` schermata, `t` tema, `g` suggerimento, `d` dischi, `p` peso scritto, `n` serie in corso, `w` larghezza).
- `build.py`: incorpora i font di `public/fonts/` e scrive `prototipo-dischi.html`.
- `gal.js`: scatta con Playwright una schermata per versione, in chiaro e in scuro, in `galleria/img/`.
- `check320.js`: le stesse schermate a 320 px, come controllo.
- `galleria/index.html`: la galleria con un selettore per gruppo. Si apre anche da file.

## Versioni scelte

- Suggerimento del peso: `g=v2`, una riga di testo sotto i campi.
- Dischi nella schermata della serie: `d=d`, «Riga unica». Suggerimento e dischi stanno nella stessa riga, il tocco apre la finestra «Dischi» e la spiegazione del suggerimento sta lì dentro.
- Riga nel recupero: `r=ar`, azione e risultato («Togli 5 · resta 20 · 15 per lato»).

Le altre versioni (A, B, C, E, F, G) restano nella galleria come confronto.

## Rifare le schermate

```bash
python3 build.py
node gal.js        # serve Playwright con Chromium
```
