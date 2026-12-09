// Le schede di Admin sono contenitori sulla larghezza: i filtri e la ricerca vanno a capo solo quando la scheda è stretta, e la soglia è
// in rem perché segua la dimensione del testo (con il testo al 200% la stessa scheda è la metà in rem). A 100% la scheda più stretta
// (320 px) è larga circa 12,9 rem: lì il layout resta quello di sempre.
export const ADMIN_CARD_SX = { p: '24px', containerType: 'inline-size' };

// Il gruppo «In attesa / Approvati / Rifiutati» sta su una riga finché c'è posto per i tre pulsanti (circa 12,4 rem); sotto va a capo
export const NARROW_FILTER = '@container (max-width: 12.8rem)';

// Il campo di ricerca e il pulsante «Cerca»: sotto questa larghezza il campo non basta più accanto al pulsante e questo scende
export const NARROW_SEARCH = '@container (max-width: 12rem)';
