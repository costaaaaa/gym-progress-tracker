// Un campo in una riga che va a capo (`flexWrap: 'wrap'`): sta accanto agli altri finché c'è posto per `basisRem` rem
// (la larghezza segue il testo della radice), poi scende; `minWidth: 0` lo lascia restringere invece di uscire dalla riga.
export const fieldInRow = (basisRem) => ({ flex: `1 1 ${basisRem}rem`, minWidth: 0 });
