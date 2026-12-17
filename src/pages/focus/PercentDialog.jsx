import { useId } from 'react';
import { Dialog, DialogContent, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import PercentTable from '../../components/PercentTable';
import { DIALOG_TEXT_SX } from '../../theme/dialogActionsWrap';
import { radius } from '../../theme/radius';

// La finestra «Percentuali» (si apre dal menu «⋯» di Focus): la tabella del 1RM dell'esercizio in corso, di sola lettura. `oneRmKg` è il
// miglior 1RM delle ultime sessioni (kg, già deciso da chi la apre), `equipment` l'attrezzo che decide il passo del carico. I colori sono
// quelli di Focus: la finestra li mette sul testo e la tabella li eredita. Si chiude con la X in testata (nessun pulsante in fondo),
// con Esc o col clic fuori. Il fuoco torna su «⋯» alla chiusura (lo fa la finestra: il bottone lo aveva prima che si aprisse il menu).
export default function PercentDialog({ open, onClose, oneRmKg, equipment, weightUnit, exerciseName }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const titleId = useId();

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={titleId} fullWidth maxWidth="xs"
      PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, ...DIALOG_TEXT_SX } }}>
      <DialogTitleWithClose id={titleId} onClose={onClose} sx={{ color: colors.text, pb: exerciseName ? 0.5 : undefined }}>{t('percent_table.title')}</DialogTitleWithClose>
      <DialogContent>
        {exerciseName && <Typography sx={{ fontSize: '1rem', color: colors.textSecondary, mb: 2, overflowWrap: 'anywhere' }}>{exerciseName}</Typography>}
        <PercentTable oneRmKg={oneRmKg} equipment={equipment} unit={weightUnit} />
      </DialogContent>
    </Dialog>
  );
}
