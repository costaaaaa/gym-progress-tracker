import { useState } from 'react';
import { Box, Typography, Button, ButtonBase, CircularProgress } from '@mui/material';
import { SkipNext as SkipNextIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { TABULAR } from '../../utils/fonts';
import { slotLabel } from './slotLabel';
import { doneSetText } from './doneSetText';
import SetsDoneDialog from './SetsDoneDialog';
import RestPlatesLine from './RestPlatesLine';
import { restPlatesLineOn } from './platesWords';
import { radius } from '../../theme/radius';
import { formatWeightInUnit } from '../../utils/weightUnit';
import { clockText, restIsOver } from '../../utils/focusSession';
import { intlLocale } from '../../i18n/format';

export default function RestTimerPhase({
  timerDuration, timerRemaining, currentExerciseName, currentExercise, currentExerciseSets, justDoneSet, techniqueOn, onEditSet,
  nextSet, nextWeightKg, nextTarget, weightUnit, onAdjust, onSkip, plates
}) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  // La finestra sta qui e non in WorkoutPhase: a recupero finito la schermata resta (si ferma a 00:00), quindi la finestra aperta
  // e i valori scritti non si toccano; l'unico modo di uscire dalla fase è «Salta timer», che con la finestra aperta non si raggiunge
  const [doneOpen, setDoneOpen] = useState(false);
  const justDone = justDoneSet ? doneSetText(t, currentExercise, justDoneSet, weightUnit) : null;
  const [minutes, seconds] = clockText(timerRemaining).split(':');
  const progress = timerDuration > 0 ? ((timerDuration - timerRemaining) / timerDuration) * 100 : 0;
  const nextWeight = nextWeightKg === null ? '' : formatWeightInUnit(nextWeightKg, weightUnit, intlLocale());
  let nextLine = '';
  if (nextWeight && nextTarget) nextLine = t('focus.next_weight_target', { weight: nextWeight, target: nextTarget });
  else if (nextWeight) nextLine = nextWeight;
  else if (nextTarget) nextLine = t('focus.next_target', { target: nextTarget });
  // I dischi da cambiare (#149): con lo strumento acceso, il bilanciere mostrato e un peso noto per la serie dopo
  const platesLineOn = restPlatesLineOn(plates, nextWeightKg, weightUnit);
  // Stile comune ai tre pulsanti sotto l'anello
  const buttonSx = {
    color: colors.text, borderColor: colors.border, borderRadius: radius.lg, fontSize: '1rem',
    '&:hover': { borderColor: colors.text, bgcolor: colors.bgElevated }
  };
  const adjustSx = { ...buttonSx, minHeight: 44, flex: 1, '&[aria-disabled="true"]': { opacity: 0.5 } };
  return (
    <Box sx={{
      minHeight: '100vh', bgcolor: colors.bg, color: colors.text,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: 3
    }}>
      {/* Anello e cifre nella stessa cella: l'anello è sempre 220 px, la cella cresce con le cifre (al 200% vanno a capo dopo i due
          punti e superano l'anello, senza uscire dallo schermo né coprire i bottoni) */}
      <Box sx={{ display: 'inline-grid', placeItems: 'center', mb: 4, '& > *': { gridArea: '1 / 1' } }}>
        <CircularProgress variant="determinate" value={progress} size={220} thickness={4} aria-label={t('focus.rest_progress_aria')}
          sx={{ color: colors.text, position: 'relative', zIndex: 1, '& .MuiCircularProgress-circle': { strokeLinecap: 'round', transition: 'stroke-dashoffset 1s linear' } }} />
        <CircularProgress variant="determinate" value={100} size={220} thickness={4} aria-hidden
          sx={{ color: colors.border, zIndex: 0 }} />
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
          <Typography variant="h2" component="div" sx={{ ...TABULAR, fontWeight: 700, color: colors.text, textAlign: 'center' }}>{minutes}:<wbr />{seconds}</Typography>
          <Typography variant="caption" component="h1" tabIndex={-1} sx={{ color: colors.textSecondary, mt: 0.5 }}>{t('focus.rest')}</Typography>
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 2, width: '100%', maxWidth: 280, mb: 3 }}>
        <Button variant="outlined" size="large" aria-label={t('focus.rest_minus15_aria')} aria-disabled={timerRemaining === 0 ? 'true' : undefined}
          onClick={() => onAdjust(-15)} sx={adjustSx}>{t('focus.rest_minus15')}</Button>
        <Button variant="outlined" size="large" aria-label={t('focus.rest_plus15_aria')} onClick={() => onAdjust(15)} sx={adjustSx}>{t('focus.rest_plus15')}</Button>
      </Box>
      <Typography variant="body1" sx={{ color: colors.textSecondary, mb: justDone ? 0.5 : 1 }}>{currentExerciseName}</Typography>
      {justDone && (
        // Un bottone solo con la serie appena fatta: apre «Serie fatte» con quella serie già in modifica. Il fuoco va sul bottone
        // prima di aprire (alcuni browser non lo danno al tocco) e la finestra lo riporta lì alla chiusura
        <ButtonBase onClick={(e) => { e.currentTarget.focus(); setDoneOpen(true); }} aria-haspopup="dialog"
          aria-label={t('focus.edit_set.open_aria', { exercise: currentExerciseName, name: justDone.name, text: justDone.ariaText })}
          sx={{ minHeight: 44, mb: 0.5, px: 1.5, py: 0.5, borderRadius: radius.md, textAlign: 'center', maxWidth: '100%' }}>
          {/* Un solo elemento dentro il bottone: gli spazi fra i pezzi in un bottone flex sparirebbero */}
          <Typography component="span" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            <Box component="span" sx={{ color: colors.textSecondary, fontVariantNumeric: 'tabular-nums' }}>{justDone.name} · {justDone.text} · </Box>
            <Box component="span" sx={{ color: colors.text, fontWeight: 600 }}>{t('focus.edit_set.rest_action')}</Box>
          </Typography>
        </ButtonBase>
      )}
      <Typography variant="body2" sx={{ color: colors.textSecondary, mb: nextLine ? 0.5 : 4 }}>{nextSet && slotLabel(t, nextSet, 'next')}</Typography>
      {nextLine && <Typography variant="body1" data-testid="rest-next-set" sx={{ color: colors.text, fontWeight: 600, mb: platesLineOn ? 0.5 : 4, textAlign: 'center' }}>{nextLine}</Typography>}
      {platesLineOn && <RestPlatesLine barKey={plates.barKey} nextWeightKg={nextWeightKg} justDoneWeightKg={justDoneSet?.weight} weightUnit={weightUnit} />}
      <Button variant="outlined" size="large" startIcon={<SkipNextIcon />} onClick={onSkip}
        sx={{ ...buttonSx, px: 4, py: 1.5 }}>
        {t('focus.skip_timer')}
      </Button>
      {justDone && (
        <SetsDoneDialog open={doneOpen} onClose={() => setDoneOpen(false)} exercise={currentExercise} sets={currentExerciseSets}
          weightUnit={weightUnit} techniqueOn={techniqueOn} onEditSet={onEditSet} startEditing={justDoneSet.setNumber}
          announcement={restIsOver(timerDuration, timerRemaining) ? t('focus.rest_over') : ''} />
      )}
    </Box>
  );
}
