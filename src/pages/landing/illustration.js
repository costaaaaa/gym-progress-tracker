// Le illustrazioni della landing (il telefono finto, la scheda di allenamento, il grafico) sono disegni di una schermata:
// `aria-hidden`, a misura fissa come un'immagine. Il corpo del testo al loro interno non segue la dimensione del testo della
// pagina (uno schermo di telefono è largo 320 px e il disegno non si riflusso): 16 px sul disegno e i testi dentro in `em`.
// Il testo vero della pagina, accanto al disegno, cresce con il testo scelto nel browser. Questo file è fuori da fontSizeGuard.
export const ILLUSTRATION_TEXT = { fontSize: '16px' };
// Un disegno largo più della pagina (il telefono, 320 px, con 288 px a 320 px di finestra): il corpo segue la larghezza del contenitore,
// come un'immagine che si rimpicciolisce (14,4 px a 288 px), e non supera mai 16 px. Con un contenitore di 320 px o più il corpo resta 16 px,
// a qualunque dimensione del testo. Un antenato del disegno deve essere un contenitore (`containerType: 'inline-size'`): senza, 100cqw è la finestra.
// Senza `cqw` (browser vecchi) la dichiarazione con 100cqw sarebbe scartata e il disegno prenderebbe il corpo della pagina: resta il ripiego a 16 px.
export const ILLUSTRATION_FIT_WIDTH = { ...ILLUSTRATION_TEXT, '@supports (width: 1cqw)': { fontSize: 'min(16px, calc(100cqw / 20))' } };
