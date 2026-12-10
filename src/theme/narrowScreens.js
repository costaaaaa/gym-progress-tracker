// Soglie dei telefoni. Il .95 fa valere la regola anche con zoom frazionari.
// Sotto 360 px la scritta del marchio resta solo per gli screen reader.
export const BELOW_360 = '@media (max-width:359.95px)';

// Testo che va a capo (anche in mezzo a una parola) e, in un riquadro largo almeno 20 rem, sta su una riga con i puntini.
// 20 rem sono i 320 px di un riquadro a 390 px di finestra a 100%: sotto, o con il testo ingrandito (la query a contenitore in rem
// segue la dimensione del testo), il nome va a capo invece di perdere parole. Il riquadro va dichiarato contenitore
// (`containerType: 'inline-size'`): senza, la query non si applica mai e il testo va sempre a capo.
export const ELLIPSIS_IN_WIDE_BOX = {
  overflowWrap: 'anywhere',
  '@container (min-width: 20rem)': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};
