import { Button, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions } from '@mui/material';
import { useFocusColors } from './useFocusColors';
import { radius } from '../../theme/radius';
import { DIALOG_ROOT_SX, DIALOG_ACTIONS_WRAP_SX } from '../../theme/dialogActionsWrap';

// Conferma d'uscita, uguale in Workout e Summary: cambiano solo i testi
export default function QuitDialog({ open, onClose, onConfirm, title, text, stayLabel, exitLabel, destructive = false }) {
  const { colors } = useFocusColors();
  return (
    <Dialog open={open} onClose={onClose} sx={DIALOG_ROOT_SX}
      PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, overflowWrap: 'anywhere' } }}>
      <DialogTitle sx={{ color: colors.text }}>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ color: colors.textSecondary }}>{text}</DialogContentText>
      </DialogContent>
      {/* Con il testo al 200% i due bottoni non stanno affiancati: vanno a capo */}
      <DialogActions sx={DIALOG_ACTIONS_WRAP_SX}>
        <Button onClick={onClose} sx={{ color: colors.textSecondary }}>{stayLabel}</Button>
        <Button onClick={onConfirm} sx={{ color: destructive ? colors.primaryText : colors.text }}>{exitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
