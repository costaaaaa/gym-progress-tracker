import { useTranslation } from 'react-i18next';
import { Stack, Typography } from '@mui/material';
import { achievementLabel } from '../i18n/labels';

// Righe con ciò che cambierebbe, usate da due finestre dello Storico: `DeleteWorkoutDialog` (sotto il testo di conferma) e
// `EditWorkoutDateDialog` (sotto il campo della data). Mostrano ciò che il server ha calcolato in anteprima: punti (`xp_delta`, o
// `xp_removed` per l'eliminazione), streak, traguardi persi e traguardi sbloccati. Il modulo Livelli è facoltativo: con `showLevels`
// falso il componente non mostra niente, nemmeno quando l'anteprima è fallita. Con Livelli attivo e `failed` vero (richiesta caduta,
// risposta non riuscita o senza `success`) c'è una sola riga che dice che l'effetto non si è potuto calcolare, al posto delle altre:
// non sapere e non avere niente da dire sono due cose diverse. Se l'anteprima non è ancora arrivata, o è arrivata senza punti, streak
// e traguardi che cambiano, non c'è nessuna riga. La distanza tra le righe è di questo componente; quella da ciò che sta sopra la
// decide la finestra: `DeleteWorkoutDialog` con `sx`, `EditWorkoutDateDialog` con lo spazio del suo contenitore.
const ChangePreview = ({ preview, failed = false, showLevels, weightUnit, sx }) => {
  const { t } = useTranslation();
  if (!showLevels) return null;
  const rows = [];
  if (failed) {
    rows.push(['failed', t('history.preview.failed')]);
  } else if (preview) {
    const xpDelta = preview.xp_delta ?? -(preview.xp_removed ?? 0);
    if (xpDelta > 0) rows.push(['gain-xp', t('history.preview.gain_xp', { xp: xpDelta })]);
    if (xpDelta < 0) rows.push(['lose-xp', t('history.preview.lose_xp', { xp: -xpDelta })]);
    if (preview.streak_before !== preview.streak_after) {
      rows.push(['streak', t('history.streak_change', { from: preview.streak_before, to: preview.streak_after })]);
    }
    (preview.achievements_unlocked ?? []).forEach(key => rows.push([`gain-${key}`, t('history.preview.gain_achievement', { label: achievementLabel(key, undefined, weightUnit) })]));
    (preview.achievements_removed ?? []).forEach(key => rows.push([`lose-${key}`, t('history.preview.lose_achievement', { label: achievementLabel(key, undefined, weightUnit) })]));
  }
  if (rows.length === 0) return null;
  return (
    <Stack spacing={0.5} sx={sx}>
      {rows.map(([key, text]) => <Typography key={key}>{text}</Typography>)}
    </Stack>
  );
};

export default ChangePreview;
