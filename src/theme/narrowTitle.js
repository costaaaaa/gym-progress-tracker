// Titoli che con il testo molto ingrandito si spezzano anche dentro una parola, col trattino. A dimensione normale nulla cambia:
// la sillabazione (`hyphens: auto`, che usa la lingua di `<html lang>`: it o en, vedi i18n/index.js) altrimenti cambierebbe dove va a
// capo un titolo di due parole a 320 px. La query a contenitore in rem segue il testo della radice: il blocco del titolo è largo
// 18rem a 100% (288 px a 320 px) e meno di 11rem a 200%; sotto 17rem si sillaba.
// `TITLE_BLOCK_SX` va sul blocco che contiene il titolo: deve avere una larghezza che non dipende dal contenuto (un blocco o un
// contenitore flex a tutta larghezza, non un elemento che si adatta al contenuto).
export const TITLE_BLOCK_SX = { containerType: 'inline-size' };
export const TITLE_TEXT_SX = { overflowWrap: 'anywhere', '@container (max-width: 17rem)': { hyphens: 'auto' } };
