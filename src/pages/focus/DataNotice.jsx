import { Alert, Box, Button, CircularProgress } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ALERT_ACTION_SX } from '../../theme/alertAction';

// Avviso non bloccante della scelta del giorno e di «Riprendi l'allenamento»: lo storico o l'account non si sono letti (gli ultimi
// pesi e alcune funzioni possono mancare), ci si allena lo stesso. `LoadError` è invece per le schede non lette. `notice` è
// `dataNotice` di useFocusSession (null = niente da dire): `onRetry` rilegge solo ciò che è mancato, `retrying` mette la rotella al
// posto di «Riprova», `attempt` conta le riletture fallite.
// Per chi ascolta è uno stato, non un allarme: il contenitore `role="status"` resta al suo posto e l'avviso dentro si rimonta a ogni
// rilettura fallita (`key={attempt}`), così il testo, cambiando dentro un'area già presente, viene letto di nuovo.
// «Riprova» sparisce durante la rilettura: il fuoco passa prima al titolo della schermata, altrimenti finirebbe sul <body>.
export default function DataNotice({ notice }) {
  const { t } = useTranslation();
  if (!notice) return null;
  const retry = (event) => {
    event.currentTarget.closest('main')?.querySelector('h1')?.focus({ preventScroll: true });
    notice.onRetry();
  };
  const action = notice.retrying
    ? <Box sx={{ minHeight: 44, minWidth: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CircularProgress size={24} color="inherit" aria-label={t('common.loading')} /></Box>
    : <Button color="inherit" onClick={retry} sx={{ minHeight: 44, fontSize: '1rem', fontWeight: 600 }}>{t('progress.retry')}</Button>;
  return (
    <Box role="status" sx={{ textAlign: 'left', mb: 3 }}>
      <Alert key={notice.attempt} role={null} severity="warning" sx={{ fontSize: '1rem', ...ALERT_ACTION_SX }} action={action}>
        {t('focus.data_missing')}
      </Alert>
    </Box>
  );
}
