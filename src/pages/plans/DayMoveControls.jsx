import { useEffect, useRef, useState } from 'react';
import { Box, IconButton } from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import { useTranslation } from 'react-i18next';

// Le frecce su e giù di un giorno, accanto al suo nome (come quelle degli esercizi: stesse icone, area toccabile di 44 px).
// `index` e `count` sono il posto del giorno e quanti giorni ha la scheda: la prima «su» e l'ultima «giù» sono spente, e con un
// giorno solo lo sono tutte e due. Spente non vuol dire `disabled` (uscirebbero dal giro della tastiera e il fuoco si perderebbe
// quando il giorno arriva in cima o in fondo): hanno `aria-disabled`, l'aspetto spento e il tocco non fa niente; la freccia
// toccata ha `aria-busy` finché la richiesta è in corso.
// `onMove(giorno, direzione)` risolve true se il giorno si è spostato. Allora il fuoco resta sulla freccia toccata dello stesso
// giorno, che a schermo è altrove (React lo rimette a posto e il browser può perdere il fuoco); se quella ora è spenta (il giorno
// è diventato il primo o l'ultimo) va sull'altra freccia dello stesso giorno. Un tocco ignorato o rifiutato non sposta il fuoco.
const DayMoveControls = ({ day, index, count, onMove }) => {
  const { t } = useTranslation();
  const upRef = useRef(null);
  const downRef = useRef(null);
  const [touched, setTouched] = useState(null); // la direzione della richiesta in corso, di questo giorno
  const [moved, setMoved] = useState(null); // { direction } dopo uno spostamento riuscito: l'effetto qui sotto rimette il fuoco
  const atTop = index === 0;
  const atBottom = index === count - 1;

  useEffect(() => {
    if (!moved) return;
    const [wanted, other] = moved.direction === 'up' ? [upRef, downRef] : [downRef, upRef];
    const wantedIsOff = moved.direction === 'up' ? atTop : atBottom;
    (wantedIsOff ? other : wanted).current?.focus();
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = async (direction) => {
    if (direction === 'up' ? atTop : atBottom) return;
    setTouched(direction);
    const done = await onMove(day, direction);
    setTouched(null);
    if (done) setMoved({ direction });
  };

  const control = (direction, ref, off, Icon) => (
    <IconButton
      ref={ref}
      aria-label={t(direction === 'up' ? 'plans.move_day_up.aria' : 'plans.move_day_down.aria', { name: day.name })}
      aria-disabled={off || undefined}
      aria-busy={touched === direction || undefined}
      onClick={() => handle(direction)}
      sx={{
        width: 44, height: 44, minWidth: 44, minHeight: 44, color: 'text.secondary',
        '&[aria-disabled="true"]': { color: 'action.disabled', cursor: 'default', '&:hover': { bgcolor: 'transparent' } },
      }}
    >
      <Icon fontSize="small" />
    </IconButton>
  );

  // Il margine negativo a destra porta l'icona al bordo del riquadro, come il gruppo di comandi degli esercizi
  return (
    <Box sx={{ display: 'flex', flexShrink: 0, mr: -1.5 }}>
      {control('up', upRef, atTop, ArrowUpwardIcon)}
      {control('down', downRef, atBottom, ArrowDownwardIcon)}
    </Box>
  );
};

export default DayMoveControls;
