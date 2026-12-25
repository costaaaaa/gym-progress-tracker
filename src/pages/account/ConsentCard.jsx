import { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  Link,
} from '@mui/material';
import Switch from '@mui/material/Switch';
import { Download as DownloadIcon } from '@mui/icons-material';
import { useTranslation, Trans } from 'react-i18next';
import { legalPaths } from '../../i18n/paths';
import { getConsents, setConsent } from '../../utils/consent';
import { requestErrorText } from '../../utils/requestError';
import ButtonSpinner from '../../components/ButtonSpinner';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import SettingOutcome from '../../components/SettingOutcome';
import { SWITCH_SLOT } from '../../utils/switchStyles';
import useDataExport from '../../hooks/useDataExport';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';

// Esito della finestra di revoca: l'errore della revoca e l'esito dello scaricamento partito da lì, entrambi letti dentro la finestra
const NO_OUTCOME = { status: '', error: '' };

// Consenso per le misure corporee (dati sulla salute): concessione e revoca. La revoca cancella le misure, quindi chiede
// conferma in una finestra e propone prima l'export (`username` dà il nome al file).
// Con la finestra aperta il resto della pagina è nascosto ai lettori di schermo, la notifica della pagina non verrebbe letta: l'errore
// della revoca e l'esito (riuscita o errore) dello scaricamento partito dalla finestra si leggono quindi dentro la finestra, nelle
// regioni di SettingOutcome, e non in `notify`. Lo scaricamento usa lo stesso hook della card «Esporta»: qui gli si passa un `notify`
// locale, quella card e la schermata dell'email non cambiano. La riuscita della revoca (la finestra si chiude) resta in `notify`.
// L'esito si svuota a ogni conferma, a ogni scaricamento e a ogni apertura. Finché la revoca o lo scaricamento sono in corso la
// finestra non si può chiudere (X, Esc, sfondo, «Annulla») e la conferma è spenta: così l'esito non arriva a finestra chiusa.
const ConsentCard = ({ username, notify }) => {
  const { t, i18n } = useTranslation();
  const [outcome, setOutcome] = useState(NO_OUTCOME);
  const { exporting: exportLoading, download } = useDataExport(
    username,
    (message, severity) => setOutcome(severity === 'error' ? { status: '', error: message } : { status: message, error: '' }),
  );
  const [healthConsent, setHealthConsent] = useState(null); // null = non ancora caricato
  const [consentBusy, setConsentBusy] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  // Consenso dato a una versione precedente del testo: va riconfermato
  const [healthConsentOutdated, setHealthConsentOutdated] = useState(false);

  useEffect(() => {
    getConsents()
      .then((consents) => {
        setHealthConsent(consents.health_data.granted);
        setHealthConsentOutdated(!consents.health_data.granted && consents.health_data.version !== null);
      })
      .catch((error) => console.error('Errore nel caricamento dei consensi:', error));
  }, []);

  const handleHealthConsentToggle = async (checked) => {
    if (!checked) {
      setOutcome(NO_OUTCOME);
      setRevokeDialogOpen(true);
      return;
    }
    setConsentBusy(true);
    try {
      await setConsent('health_data', 'grant');
      setHealthConsent(true);
      setHealthConsentOutdated(false);
    } catch (error) {
      notify(requestErrorText(error, t), 'error');
    } finally {
      setConsentBusy(false);
    }
  };

  const closeRevoke = () => setRevokeDialogOpen(false);

  const handleDownloadData = () => {
    setOutcome(NO_OUTCOME);
    return download();
  };

  const handleConfirmRevoke = async () => {
    setOutcome(NO_OUTCOME);
    setConsentBusy(true);
    try {
      const result = await setConsent('health_data', 'revoke');
      setHealthConsent(false);
      setHealthConsentOutdated(false);
      setRevokeDialogOpen(false);
      notify(
        result.deleted_stats > 0
          ? t('account.consent.revoked_deleted')
          : t('account.consent.revoked'),
        'success'
      );
    } catch (error) {
      setOutcome({ status: '', error: requestErrorText(error, t) });
    } finally {
      setConsentBusy(false);
    }
  };

  // Revoca o scaricamento in corso: la finestra resta com'è finché non finiscono
  const busy = consentBusy || exportLoading;

  return (
    <>
      <Card sx={{ p: '24px' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="cardTitle">{t('account.consent.title')}</Typography>
          <Box component="label" sx={SWITCH_SLOT}>
            <Switch
              checked={healthConsent === true}
              disabled={healthConsent === null || consentBusy}
              onChange={(e) => handleHealthConsentToggle(e.target.checked)}
              inputProps={{ 'aria-label': t('account.consent.aria') }}
            />
          </Box>
        </Box>
        <Box sx={{ maxWidth: 520 }}>
          <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 0.5 }}>
            {t('account.consent.help')}
          </Typography>
          {healthConsentOutdated && healthConsent !== true && (
            <Typography sx={{ fontSize: '1rem', color: 'warning.text', mt: 0.5 }}>
              {t('account.consent.outdated')}
            </Typography>
          )}
        </Box>
        <Typography sx={{ fontSize: '1rem', mt: 1.5 }}>
          <Link href={legalPaths(i18n.language).privacy} target="_blank" rel="noopener noreferrer">{t('account.privacy')}</Link>
          {' · '}
          <Link href={legalPaths(i18n.language).terms} target="_blank" rel="noopener noreferrer">{t('account.terms')}</Link>
        </Typography>
      </Card>

      <Dialog open={revokeDialogOpen} onClose={() => !busy && closeRevoke()} fullWidth maxWidth="sm" PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
        <DialogTitleWithClose onClose={closeRevoke} blocked={busy}>{t('account.revoke.title')}</DialogTitleWithClose>
        <DialogContent>
          <DialogContentText sx={{ mb: 2, color: 'text.primary' }}>
            <Trans i18nKey="account.revoke.body" components={{ strong: <strong /> }} />
          </DialogContentText>
          <Button
            variant="outlined"
            startIcon={exportLoading ? <ButtonSpinner size={16} /> : <DownloadIcon />}
            onClick={handleDownloadData}
            disabled={exportLoading || consentBusy}
            sx={{ fontSize: '1rem' }}
          >
            {t('account.revoke.export_first')}
          </Button>
          <SettingOutcome {...outcome} />
        </DialogContent>
        <DialogActions sx={FULL_WIDTH_DIALOG_WRAP_GROWN.actionsSx}>
          <Button onClick={closeRevoke} disabled={busy} sx={{ fontSize: '1rem' }}>{t('common.cancel')}</Button>
          <Button onClick={handleConfirmRevoke} color="error" variant="contained" disabled={busy} sx={{ fontSize: '1rem' }}>
            {t('account.revoke.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default ConsentCard;
