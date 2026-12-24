import { useEffect, useRef, useState } from 'react';
import { Box, IconButton } from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';

// Le frecce su e giù di un giorno o di un esercizio (area toccabile di 44 px). `upLabel` e `downLabel` sono i nomi accessibili
// già tradotti, quindi il componente non sa se muove un giorno o un esercizio.
// `index` e `count` sono il posto nell'elenco e quanti elementi ha: la prima «su» e l'ultima «giù» sono spente, e con un
// elemento solo lo sono tutte e due. Spente non vuol dire `disabled` (uscirebbero dal giro della tastiera e il fuoco si perderebbe
// quando l'elemento arriva in cima o in fondo): hanno `aria-disabled`, l'aspetto spento e il tocco non fa niente; la freccia
// toccata ha `aria-busy` finché la richiesta è in corso (`movingDirection`, che arriva da useMoveOnce: un tocco ignorato non lo cambia).
// `onMove(direzione)` risolve true se l'elemento si è spostato. Allora il fuoco resta sulla freccia toccata dello stesso
// elemento, che a schermo è altrove (React lo rimette a posto e il browser può perdere il fuoco); se quella ora è spenta (l'elemento
// è diventato il primo o l'ultimo) va sull'altra freccia dello stesso elemento. Il fuoco si rimette solo se si è perso (sta sul
// body) o è ancora sulla freccia toccata: se nel frattempo l'utente l'ha portato altrove (un campo di una finestra, un altro
// comando, anche l'altra freccia dello stesso elemento) non si tocca. Un tocco ignorato o rifiutato non sposta il fuoco.
// `sx` aggiusta il riquadro delle due frecce (i giorni lo portano al bordo del riquadro con un margine negativo).
const MoveControls = ({ index, count, onMove, upLabel, downLabel, movingDirection = null, sx }) => {
  const upRef = useRef(null);
  const downRef = useRef(null);
  const [moved, setMoved] = useState(null); // { direction } dopo uno spostamento riuscito: l'effetto qui sotto rimette il fuoco
  const atTop = index === 0;
  const atBottom = index === count - 1;

  useEffect(() => {
    if (!moved) return;
    const [wanted, other] = moved.direction === 'up' ? [upRef, downRef] : [downRef, upRef];
    const wantedIsOff = moved.direction === 'up' ? atTop : atBottom;
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (lost || active === wanted.current) (wantedIsOff ? other : wanted).current?.focus();
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = async (direction) => {
    if (direction === 'up' ? atTop : atBottom) return;
    const done = await onMove(direction);
    if (done) setMoved({ direction });
  };

  const control = (direction, ref, off, label, Icon) => (
    <IconButton
      ref={ref}
      aria-label={label}
      aria-disabled={off || undefined}
      aria-busy={movingDirection === direction || undefined}
      onClick={() => handle(direction)}
      sx={{
        width: 44, height: 44, minWidth: 44, minHeight: 44, color: 'text.secondary',
        '&[aria-disabled="true"]': { color: 'action.disabled', cursor: 'default', '&:hover': { bgcolor: 'transparent' } },
      }}
    >
      <Icon fontSize="small" />
    </IconButton>
  );

  return (
    <Box sx={{ display: 'flex', flexShrink: 0, ...sx }}>
      {control('up', upRef, atTop, upLabel, ArrowUpwardIcon)}
      {control('down', downRef, atBottom, downLabel, ArrowDownwardIcon)}
    </Box>
  );
};

export default MoveControls;
