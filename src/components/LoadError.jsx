import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ALERT_ACTION_SX } from '../theme/alertAction';

// Lettura fallita di una pagina, di una finestra o di una card: l'errore al posto dei dati e «Riprova», che rilegge.
// Distinto dal «non c'è niente» del posto dove sta.
// «Riprova» sparisce durante la rilettura: prima il fuoco passa al contenitore più vicino con tabindex="-1" (il <main> della
// pagina, il riquadro della card), altrimenti finirebbe sul <body> e da tastiera si ripartirebbe dall'inizio della pagina.
const LoadError = ({ message, onRetry }) => {
  const { t } = useTranslation();
  const retry = (event) => {
    event.currentTarget.closest('[tabindex="-1"]')?.focus({ preventScroll: true });
    onRetry();
  };
  return (
    <Alert severity="error" sx={{ fontSize: '1rem', ...ALERT_ACTION_SX }} action={<Button color="inherit" onClick={retry} sx={{ minHeight: 44, fontSize: '1rem', fontWeight: 600 }}>{t('progress.retry')}</Button>}>
      {message}
    </Alert>
  );
};

export default LoadError;
