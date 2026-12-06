// Dialoghi che con il testo ingrandito vanno a capo, senza cambiare nulla a 100%.
// A 100% la riga dei pulsanti non cambia (se non ci stanno, il testo va a capo dentro i pulsanti). Con il testo ingrandito la
// larghezza del contenitore, misurata in rem, si restringe: sotto 19rem i pulsanti vanno a capo come righe e le parole lunghe si
// spezzano. Una query a contenitore in rem segue la dimensione del testo della radice (una query sulla finestra no).
// `overflowWrap: normal` a 100%: quello `anywhere` della finestra rimpicciolirebbe la larghezza minima dei pulsanti e una parola
// come «Condividi» verrebbe spezzata anche a 390 px.
// Il contenimento (`container-type: inline-size`) azzera la larghezza intrinseca dell'elemento: chi è contenitore deve avere una
// larghezza che non dipende dal contenuto.
//   - SHRINK_DIALOG_WRAP, per un dialogo che prende la larghezza del contenuto (Uscita, Conferma ripetizioni): il contenitore è la
//     radice di `Dialog`, tutta la finestra (a 100% i 320 px minimi sono 20rem, a 200% sono 10rem).
//   - FULL_WIDTH_DIALOG_WRAP, per un dialogo `fullWidth` o a tutto schermo (Condividi, selettore): il contenitore è la finestra del
//     dialogo (`Paper`), larga al massimo 600 px: a 200% sono al massimo 18,75rem anche su un tablet.
// Si passano con lo spread: `rootSx`, `paperSx` e `actionsSx` vanno sempre insieme.
const NARROW = '@container (max-width: 19rem)';
// L'a capo con il trattino solo con testo molto ingrandito (a 100% il testo è più largo di 12rem anche a 280 px): non cambia nulla
// a dimensione normale (la lingua della pagina, `<html lang>`, è it o en: vedi i18n/index.js)
const HYPHENS = { '@container (max-width: 12rem)': { hyphens: 'auto' } };

const ACTIONS_SX = { overflowWrap: 'normal', [NARROW]: { flexWrap: 'wrap', overflowWrap: 'anywhere' } };
const PAPER_TEXT_SX = { overflowWrap: 'anywhere' };

export const SHRINK_DIALOG_WRAP = {
  rootSx: { containerType: 'inline-size' },
  paperSx: { ...PAPER_TEXT_SX, '@container (max-width: 19rem)': { hyphens: 'auto' } },
  actionsSx: ACTIONS_SX,
};

export const FULL_WIDTH_DIALOG_WRAP = {
  paperSx: { containerType: 'inline-size', ...PAPER_TEXT_SX, ...HYPHENS },
  actionsSx: ACTIONS_SX,
};
