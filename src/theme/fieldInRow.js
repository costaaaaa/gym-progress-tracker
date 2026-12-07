// Un campo in una riga che va a capo (`flexWrap: 'wrap'`): sta accanto agli altri finché c'è posto per `basisRem` rem
// (la larghezza segue il testo della radice), poi scende; `minWidth: 0` lo lascia restringere invece di uscire dalla riga.
export const fieldInRow = (basisRem) => ({ flex: `1 1 ${basisRem}rem`, minWidth: 0 });

// Un campo che non deve scendere sotto la larghezza di un testo (l'etichetta, il segnaposto), qualunque siano il testo, la lingua e la
// dimensione del carattere. Il campo sta in una cella (una griglia a una cella) che è l'elemento della riga; nella stessa cella c'è un
// elemento nascosto con quel testo (`RULER_SX`, `visibility: hidden`, `aria-hidden`), con il suo carattere. La cella non scende sotto
// la larghezza dell'elemento nascosto (`minWidth: 'min-content'`) e, dove quella larghezza non serve, si comporta come un campo di
// `fieldInRow`: stessa base, stessa crescita.
//   - `fieldCellInRow(basisRem)`: la cella; chi ha un elemento nascosto le dà `minWidth: 'min-content'` (CELL_WITH_RULER).
//   - `FIELD_IN_CELL`: il campo riempie la cella (`width: 0` e minimo 100%) ma non ne misura il contenuto, così la larghezza intrinseca
//     della cella la decide solo l'elemento nascosto. Sta nella stessa area dell'elemento: senza, la griglia lo metterebbe sulla riga
//     sotto e la cella sarebbe più alta.
//   - `RULER_SX`: la parte dell'elemento nascosto che non dipende dal testo; il carattere lo dà chi lo usa.
export const fieldCellInRow = (basisRem) => ({ display: 'grid', ...fieldInRow(basisRem) });
export const CELL_WITH_RULER = { minWidth: 'min-content' };
export const FIELD_IN_CELL = { gridArea: '1 / 1', width: 0, minWidth: '100%' };
export const RULER_SX = { gridArea: '1 / 1', visibility: 'hidden', whiteSpace: 'nowrap', pointerEvents: 'none' };
