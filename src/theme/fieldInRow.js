// Un campo in una riga che va a capo (`flexWrap: 'wrap'`): sta accanto agli altri finché c'è posto per la base (la larghezza segue il
// testo della radice), poi scende; `minWidth: 0` lo lascia restringere invece di uscire dalla riga. La base è un numero (rem) o un
// valore CSS di `flex-basis` (es. `max(7.5rem, calc(...))`).
export const fieldInRow = (basis) => ({ flex: `1 1 ${typeof basis === 'number' ? `${basis}rem` : basis}`, minWidth: 0 });
