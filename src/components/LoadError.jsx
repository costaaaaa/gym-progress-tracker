import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';

// Lettura fallita di una pagina (Progressi, Schede, Focus, Livelli): l'errore al posto dei dati e «Riprova», che rilegge.
// Distinto dal «non c'è niente» di ogni pagina.
const LoadError = ({ message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <Alert severity="error" sx={{ fontSize: '1rem' }} action={<Button color="inherit" onClick={onRetry} sx={{ minHeight: 44, fontSize: '1rem', fontWeight: 600 }}>{t('progress.retry')}</Button>}>
      {message}
    </Alert>
  );
};

export default LoadError;
