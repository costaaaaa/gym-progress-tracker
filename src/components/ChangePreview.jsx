import { useTranslation } from 'react-i18next';
import { Stack, Typography } from '@mui/material';
import { achievementLabel } from '../i18n/labels';

// Cosa cambia secondo il server (anteprima di delete.php o update_date.php): XP, streak e traguardi.
// Eliminare dà xp_removed, spostare xp_delta; i traguardi sbloccati ci sono solo spostando.
// `failed`: l'anteprima è stata chiesta e non è arrivata (richiesta caduta, risposta non riuscita o senza `success`): con Livelli
// attivo una riga lo dice, perché «niente da dire» e «non lo so» non sono la stessa cosa. La conferma della finestra resta attiva.
// Punti, streak e traguardi sono del modulo Livelli: con `showLevels` falso non si mostra niente. La distanza tra le righe è di
// questo componente; quella da ciò che sta sopra la decide la finestra con `sx`.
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
