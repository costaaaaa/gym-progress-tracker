// Le illustrazioni della landing (il telefono finto, la scheda di allenamento, il grafico) sono disegni di una schermata:
// `aria-hidden`, a misura fissa come un'immagine. Il corpo del testo al loro interno non segue la dimensione del testo della
// pagina (uno schermo di telefono è largo 320 px e il disegno non si riflusso): 16 px sul disegno e i testi dentro in `em`.
// Il testo vero della pagina, accanto al disegno, cresce con il testo scelto nel browser. Questo file è fuori da fontSizeGuard.
export const ILLUSTRATION_TEXT = { fontSize: '16px' };
// Un disegno largo più della pagina (il telefono, 320 px, con 288 px a 320 px di finestra): con il testo ingrandito (288 px sono 9 rem a 200%)
// il corpo segue la larghezza del contenitore, come un'immagine che si rimpicciolisce (14,4 px a 288 px), mai oltre 16 px. A 100% il
// contenitore è largo almeno 18 rem: la soglia non scatta e il corpo resta 16 px. Un antenato del disegno deve essere un contenitore (`containerType: 'inline-size'`).
export const ILLUSTRATION_FIT_WIDTH = { '@container (max-width: 17rem)': { fontSize: 'min(16px, calc(100cqw / 20))' } };
