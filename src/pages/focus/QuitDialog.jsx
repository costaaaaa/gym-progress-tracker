import { Button, Dialog, DialogContent, DialogContentText, DialogActions } from '@mui/material';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { useFocusColors } from './useFocusColors';
import { radius } from '../../theme/radius';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';

// Conferma d'uscita, uguale in Workout e Summary: cambiano solo i testi
export default function QuitDialog({ open, onClose, onConfirm, title, text, stayLabel, exitLabel, destructive = false }) {
  const { colors } = useFocusColors();
  return (
    <Dialog open={open} onClose={onClose} sx={SHRINK_DIALOG_WRAP.rootSx}
      PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, ...SHRINK_DIALOG_WRAP.paperSx } }}>
      <DialogTitleWithClose onClose={onClose} sx={{ color: colors.text }}>{title}</DialogTitleWithClose>
      <DialogContent>
        <DialogContentText sx={{ color: colors.textSecondary }}>{text}</DialogContentText>
      </DialogContent>
      {/* Con il testo al 200% i due bottoni non stanno affiancati: vanno a capo */}
      <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
        <Button onClick={onClose} sx={{ color: colors.textSecondary }}>{stayLabel}</Button>
        <Button onClick={onConfirm} sx={{ color: destructive ? colors.primaryText : colors.text }}>{exitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
