import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';

// Lettura fallita di una pagina, di una finestra o di una card: l'errore al posto dei dati e «Riprova», che rilegge.
// Distinto dal «non c'è niente» del posto dove sta.
// «Riprova» sparisce durante la rilettura: prima di rileggere il fuoco passa al contenitore più vicino che può riceverlo
// (tabindex="-1": il <main> della pagina, il riquadro della card), altrimenti finirebbe sul <body> e chi usa la tastiera
// o un lettore di schermo ripartirebbe dall'inizio della pagina.
const LoadError = ({ message, onRetry }) => {
  const { t } = useTranslation();
  const retry = (event) => {
    event.currentTarget.closest('[tabindex="-1"]')?.focus({ preventScroll: true });
    onRetry();
  };
  return (
    <Alert severity="error" sx={{ fontSize: '1rem' }} action={<Button color="inherit" onClick={retry} sx={{ minHeight: 44, fontSize: '1rem', fontWeight: 600 }}>{t('progress.retry')}</Button>}>
      {message}
    </Alert>
  );
};

export default LoadError;
