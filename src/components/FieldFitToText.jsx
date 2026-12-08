import { cloneElement } from 'react';
import { Box } from '@mui/material';

// Un campo che non scende sotto la larghezza di un testo (l'etichetta, il segnaposto), qualunque siano il testo, la lingua e la
// dimensione del carattere: niente minimi scritti a mano. Lo usano il segnaposto «a cedimento» del Focus e i campi del selettore.
//
// Come funziona. Il campo sta in una cella (una griglia a una cella) che è l'elemento della riga `flexWrap: 'wrap'`; nella stessa cella
// c'è un elemento nascosto con quel testo (`aria-hidden`, `visibility: hidden`, `white-space: nowrap`), nella stessa area `1 / 1`, con il
// carattere che ha il testo nel campo (`rulerSx`, e `textSx` per un carattere diverso dentro lo stesso elemento). La cella non scende
// sotto la larghezza dell'elemento (`min-width: min-content`): l'elemento è una misura esatta, non una stima, quindi segue testo,
// lingua e dimensione del carattere. Dove quella larghezza non serve la cella si comporta come un campo con base `basis`: stessa
// base, stessa crescita, `min-width: 0` se non c'è testo da misurare.
//   - Il campo riempie la cella (`width: 0` e minimo 100%) ma non ne misura il contenuto, così la larghezza intrinseca della cella
//     la decide solo l'elemento nascosto. Sta nella stessa area dell'elemento: senza, la griglia lo metterebbe sulla riga sotto e la
//     cella sarebbe più alta (di 29 px a 100%). Il campo è l'unico figlio: gli si aggiungono queste regole al suo `sx`.
//   - L'elemento nascosto ha un tetto, 100vw meno i due margini della pagina (16 px l'uno): un testo più largo della riga, per esempio
//     un minimo a tre cifre a 200%, farebbe uscire la cella dallo schermo e la pagina scorrerebbe in orizzontale. Oltre il tetto il
//     campo si taglia (il segnaposto con i puntini) ma la pagina resta ferma; `overflow: clip` perché anche il testo nascosto che esce
//     dal riquadro allargherebbe l'area scorrevole (non `hidden`: farebbe dell'elemento un contenitore scorrevole, e la cella non
//     misurerebbe più il suo testo). Non è in percentuale: quella è della cella, che dipende
//     proprio dall'elemento. Vale per le righe larghe quanto la pagina; in una finestra la riga è più stretta, ma le etichette sono
//     molto più corte.
const FIELD_IN_CELL = { gridArea: '1 / 1', width: 0, minWidth: '100%' };
const RULER_SX = {
  gridArea: '1 / 1', maxWidth: 'calc(100vw - 32px)', overflow: 'clip', visibility: 'hidden', whiteSpace: 'nowrap', pointerEvents: 'none',
};

// `text`: il testo da misurare (vuoto: nessun elemento nascosto, la cella è un campo come gli altri). `basis`: la base del campo nella
// riga, valore CSS di `flex-basis` (es. `7.5rem`). `rulerSx`: il carattere dell'elemento nascosto (oggetto o funzione del tema).
// `textSx`: se serve, il carattere di un elemento interno. `children`: il campo.
export default function FieldFitToText({ text, basis, rulerSx, textSx, children }) {
  const field = cloneElement(children, { sx: [FIELD_IN_CELL, children.props.sx] });
  return (
    <Box sx={{ display: 'grid', flex: `1 1 ${basis}`, minWidth: text ? 'min-content' : 0 }}>
      {field}
      {text && (
        <Box component="span" aria-hidden="true" sx={[RULER_SX, rulerSx]}>
          {textSx ? <Box component="span" sx={textSx}>{text}</Box> : text}
        </Box>
      )}
    </Box>
  );
}
