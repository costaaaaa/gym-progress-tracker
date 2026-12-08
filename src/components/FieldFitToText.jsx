import { cloneElement } from 'react';
import { Box } from '@mui/material';
import { fieldInRow } from '../theme/fieldInRow';

// Un campo che non scende sotto la larghezza di un testo (l'etichetta, il segnaposto), qualunque siano il testo, la lingua e la
// dimensione del carattere: niente minimi scritti a mano. Lo usano il segnaposto «a cedimento» del Focus e i campi del selettore.
//
// Contratto: `children` è un solo elemento, un campo MUI (TextField) che accetta `sx`: il componente ne aggiunge le regole al suo `sx`
// con `cloneElement`. Con più figli o un testo il componente si rompe; con un componente che ignora `sx` le regole non arrivano e il
// campo non riempie la cella.
//
// Come funziona. Il campo sta in una cella (una griglia a una cella) che è l'elemento della riga `flexWrap: 'wrap'`; nella stessa cella
// c'è un elemento nascosto con quel testo (`aria-hidden`, `visibility: hidden`, `white-space: nowrap`), nella stessa area `1 / 1`, con il
// carattere che ha il testo nel campo (`rulerSx`, e `textSx` per un carattere diverso dentro lo stesso elemento). La cella non scende
// sotto la larghezza dell'elemento (`min-width: min-content`): l'elemento è una misura esatta, non una stima, quindi segue testo,
// lingua e dimensione del carattere. Dove quella larghezza non serve la cella si comporta come un campo con base `basis`
// (`fieldInRow`): stessa base, stessa crescita, `min-width: 0` se non c'è testo da misurare.
//   - Il campo riempie la cella (`width: 0` e minimo 100%) ma non ne misura il contenuto, così la larghezza intrinseca della cella
//     la decide solo l'elemento nascosto. Sta nella stessa area dell'elemento: senza, la griglia lo metterebbe sulla riga sotto e la
//     cella sarebbe più alta (di 29 px a 100%).
//   - `maxTextWidth` (facoltativo, senza non c'è tetto): la larghezza massima dell'elemento nascosto, non in percentuale, che è della
//     cella e dipende proprio dall'elemento. Serve a un testo che può essere più largo della riga, per esempio un minimo a tre cifre a
//     200%: farebbe uscire la cella dallo schermo e la pagina scorrerebbe in orizzontale. Oltre il tetto il campo si taglia (il
//     segnaposto con i puntini) ma la pagina resta ferma. Con il tetto va `overflow: clip`, perché anche il testo nascosto che esce dal
//     riquadro allargherebbe l'area scorrevole; non `hidden`, che fa dell'elemento un contenitore scorrevole e la cella non
//     misurerebbe più il suo testo.
//   - Limiti del tetto: con `100vw` (la larghezza dello schermo) sul desktop la barra di scorrimento verticale lo fa più largo della
//     pagina visibile, e conta solo con lo zoom del browser; dove `overflow: clip` non c'è (Safari prima della 16), con un minimo a tre
//     cifre, testo al 200% e schermo stretto, la pagina scorre di circa 15 px.
const FIELD_IN_CELL = { gridArea: '1 / 1', width: 0, minWidth: '100%' };
const RULER_SX = { gridArea: '1 / 1', visibility: 'hidden', whiteSpace: 'nowrap', pointerEvents: 'none' };

// `text`: il testo da misurare (vuoto: nessun elemento nascosto, la cella è un campo come gli altri). `basis`: la base del campo nella
// riga, un numero (rem) o un valore CSS di `flex-basis` (vedi `fieldInRow`). `maxTextWidth`: il tetto alla larghezza dell'elemento
// nascosto, valore CSS (es. `calc(100vw - 32px)`). `rulerSx`: il carattere dell'elemento nascosto (oggetto o funzione del tema).
// `textSx`: se serve, il carattere di un elemento interno. `children`: il campo.
export default function FieldFitToText({ text, basis, maxTextWidth, rulerSx, textSx, children }) {
  const field = cloneElement(children, { sx: [FIELD_IN_CELL, children.props.sx] });
  return (
    <Box sx={{ display: 'grid', ...fieldInRow(basis), ...(text && { minWidth: 'min-content' }) }}>
      {field}
      {text && (
        <Box component="span" aria-hidden="true" sx={[RULER_SX, maxTextWidth && { maxWidth: maxTextWidth, overflow: 'clip' }, rulerSx]}>
          {textSx ? <Box component="span" sx={textSx}>{text}</Box> : text}
        </Box>
      )}
    </Box>
  );
}
