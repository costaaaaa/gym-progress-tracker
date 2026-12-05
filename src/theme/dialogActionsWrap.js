// Pulsanti di un dialogo che con il testo ingrandito vanno a capo, senza cambiare nulla a 100%.
// A 100% la riga non cambia (se i pulsanti non ci stanno, il testo va a capo dentro i pulsanti). Con il testo ingrandito la
// finestra, misurata in rem, si restringe (a 100% i 320 px minimi sono 20rem, a 200% sono 10rem): sotto 19rem i pulsanti
// vanno a capo come righe e le parole lunghe si spezzano. Una query a contenitore in rem segue la dimensione del testo della
// radice (una query sulla finestra no): il contenitore è la radice del dialogo (`sx` di `Dialog`).
// `overflowWrap: normal` a 100%: quello `anywhere` della finestra rimpicciolirebbe la larghezza minima dei pulsanti e una
// parola come «Condividi» verrebbe spezzata anche a 390 px.
export const DIALOG_ROOT_SX = { containerType: 'inline-size' };
export const DIALOG_ACTIONS_WRAP_SX = { overflowWrap: 'normal', '@container (max-width: 19rem)': { flexWrap: 'wrap', overflowWrap: 'anywhere' } };
