// Le illustrazioni della landing (il telefono finto, la scheda di allenamento, il grafico) sono disegni di una schermata:
// `aria-hidden`, a misura fissa come un'immagine. Il corpo del testo al loro interno non segue la dimensione del testo della
// pagina (uno schermo di telefono è largo 320 px e il disegno non si riflusso): 16 px sul disegno e i testi dentro in `em`.
// Il testo vero della pagina, accanto al disegno, cresce con il testo scelto nel browser. Questo file è fuori da fontSizeGuard.
export const ILLUSTRATION_TEXT = { fontSize: '16px' };
