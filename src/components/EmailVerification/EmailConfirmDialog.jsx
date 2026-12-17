import { Button, Dialog, DialogContent } from '@mui/material';
import { useTranslation } from 'react-i18next';
import DialogTitleWithClose from '../DialogTitleWithClose';
import EmailCodeForm from './EmailCodeForm';
import { FULL_WIDTH_DIALOG_WRAP_GROWN } from '../../theme/dialogActionsWrap';

// Finestra del codice a 6 cifre: dopo la registrazione, dal promemoria del giorno, dalla striscia e da Account.
// «Più tardi» la chiude; a conferma avvenuta si chiude da sola (onConfirmed).
const TITLE_ID = 'email-confirm-title';

const EmailConfirmDialog = ({ open, onClose, onConfirmed }) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={TITLE_ID} PaperProps={{ sx: FULL_WIDTH_DIALOG_WRAP_GROWN.paperSx }}>
      <DialogTitleWithClose id={TITLE_ID} onClose={onClose}>{t('emailconfirm.title')}</DialogTitleWithClose>
      <DialogContent>
        <EmailCodeForm
          autoFocus
          onConfirmed={onConfirmed}
          actions={<Button type="button" onClick={onClose} sx={{ minHeight: 44, fontSize: '1rem' }}>{t('emailconfirm.later')}</Button>}
        />
      </DialogContent>
    </Dialog>
  );
};

export default EmailConfirmDialog;
