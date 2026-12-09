import { FIELD_HEIGHT } from './fieldHeight';
import { fieldInRow } from './fieldInRow';

// Le schede di Admin sono contenitori sulla larghezza: i filtri e la ricerca vanno a capo solo quando la scheda è stretta, e la soglia è
// in rem perché segua la dimensione del testo (con il testo al 200% la stessa scheda è la metà in rem). A 100% la scheda più stretta
// (320 px) è larga circa 12,9 rem: lì il layout resta quello di sempre.
export const ADMIN_CARD_SX = { p: '24px', containerType: 'inline-size' };

// Il gruppo «In attesa / Approvati / Rifiutati» sta su una riga finché c'è posto per i tre pulsanti (circa 12,4 rem); sotto va a capo
export const NARROW_FILTER = '@container (max-width: 12.8rem)';

// Il campo di ricerca e il pulsante «Cerca»: sotto questa larghezza il campo non basta più accanto al pulsante e questo scende
export const NARROW_SEARCH = '@container (max-width: 12rem)';

// La ricerca di Gruppi e di Livello utente: la riga con il campo e «Cerca». A 100% la riga è quella di sempre (il campo a tutta
// larghezza, il pulsante accanto); con la scheda stretta va a capo e il campo prende una riga sua (base 8 rem). Il segnaposto va a capo
// tra le parole, quindi il campo può avere due righe: «Cerca» resta alto come un campo di una riga, in alto, e non si allunga con lui.
// La parola «Cerca» non si spezza: `main` ha overflow-wrap: anywhere, che ridurrebbe la larghezza minima del pulsante.
export const ADMIN_SEARCH = {
  row: { display: 'flex', gap: 1, mb: 2, [NARROW_SEARCH]: { flexWrap: 'wrap' } },
  field: { [NARROW_SEARCH]: fieldInRow(8) },
  button: { minWidth: '4rem', minHeight: FIELD_HEIGHT, alignSelf: 'flex-start', overflowWrap: 'normal', [NARROW_SEARCH]: { overflowWrap: 'anywhere' } },
};

