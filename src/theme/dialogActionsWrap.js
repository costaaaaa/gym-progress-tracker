// Dialoghi che con il testo ingrandito vanno a capo, senza cambiare nulla a 100%.
// Il testo: `overflowWrap: anywhere` sulla finestra, così una parola lunga si spezza invece di uscire (DIALOG_TEXT_SX).
// I pulsanti: a 100% la riga non cambia (se non ci stanno, il testo va a capo dentro i pulsanti). Con il testo ingrandito la
// larghezza del contenitore, misurata in rem, si restringe: sotto 19rem i pulsanti vanno a capo come righe. Una query a
// contenitore in rem segue la dimensione del testo della radice (una query sulla finestra no). La query interroga un antenato
// della riga dei pulsanti: per questo il contenitore sta sulla radice del dialogo o sulla finestra, mai sulla riga stessa.
// `overflowWrap: normal` a 100%: quello `anywhere` della finestra rimpicciolirebbe la larghezza minima dei pulsanti e una parola
// come «Condividi» verrebbe spezzata anche a 390 px.
// Il contenimento (`container-type: inline-size`) azzera la larghezza intrinseca dell'elemento: chi è contenitore deve avere una
// larghezza che non dipende dal contenuto.
//   - SHRINK_DIALOG_WRAP, per un dialogo che prende la larghezza del contenuto (Uscita, Conferma ripetizioni): il contenitore è la
//     radice di `Dialog`, tutta la finestra (a 100% i 320 px minimi sono 20rem, a 200% sono 10rem).
//   - FULL_WIDTH_DIALOG_WRAP, per un dialogo `fullWidth` o a tutto schermo (Condividi, selettore): il contenitore è la finestra del
//     dialogo (`Paper`), larga al massimo 600 px: a 200% sono al massimo 18,75rem anche su un tablet.
// Chi ha dei pulsanti che vanno a capo passa `actionsSx` alla riga dei pulsanti, `paperSx` alla finestra e, con
// SHRINK_DIALOG_WRAP, `rootSx` alla radice del Dialog (con lo spread quando il componente le accetta: Conferma ripetizioni,
// Condividi; Uscita, peso suggerito e selettore le passano una per una). Chi ha un solo pulsante (Plus) o nessuno,
// perché si chiude con la X in testata (Percentuali, Dischi, Serie fatte), usa solo `DIALOG_TEXT_SX` nella sua finestra.
export const NARROW = '@container (max-width: 19rem)';

export const DIALOG_TEXT_SX = { overflowWrap: 'anywhere' };

const ACTIONS_SX = { overflowWrap: 'normal', [NARROW]: { flexWrap: 'wrap', overflowWrap: 'anywhere' } };

export const SHRINK_DIALOG_WRAP = {
  rootSx: { containerType: 'inline-size' },
  paperSx: DIALOG_TEXT_SX,
  actionsSx: ACTIONS_SX,
};

export const FULL_WIDTH_DIALOG_WRAP = {
  paperSx: { containerType: 'inline-size', ...DIALOG_TEXT_SX },
  actionsSx: ACTIONS_SX,
};

// Come FULL_WIDTH_DIALOG_WRAP, per i dialoghi `fullWidth` fuori dal Focus, che a 100% erano già a posto: la finestra più stretta (320 px) a 100% ha una
// finestra di 16 rem, sotto i 19 rem di sopra, che quindi manderebbe a capo i pulsanti anche a 100%. Qui la soglia è 15,5 rem:
// a 100% non scatta mai, con il testo ingrandito sì (a 200% una finestra di 320 px è di 8 rem). I dialoghi del Focus (#229, #232)
// restano su FULL_WIDTH_DIALOG_WRAP: così erano su `main`.
const NARROW_OUTSIDE_FOCUS = '@container (max-width: 15.5rem)';
export const FULL_WIDTH_DIALOG_WRAP_GROWN = {
  paperSx: { containerType: 'inline-size', ...DIALOG_TEXT_SX },
  actionsSx: { overflowWrap: 'normal', [NARROW_OUTSIDE_FOCUS]: { flexWrap: 'wrap', overflowWrap: 'anywhere' } },
};
