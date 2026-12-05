import { radius } from '../../theme/radius';
import { techniqueCellSxFor } from '../../theme/choiceSx';
import { focusFieldSx } from './focusField';
import { DIALOG_ROOT_SX, DIALOG_ACTIONS_WRAP_SX } from '../../theme/dialogActionsWrap';

// L'aspetto che il Focus dà ai componenti comuni: la riga della tecnica e la conferma delle ripetizioni
// (components/TechniqueRow e components/RepsConfirmDialog: durante l'allenamento passano dagli involucri di questa cartella,
// nella correzione dal modulo) e il modulo di correzione di una serie (components/SetCorrectionForm, dalla finestra «Serie fatte»).

// Le celle della tecnica (e la loro larghezza minima in rem: quattro in fila a 320 px a dimensione normale, due per riga al 200%)
export const FOCUS_TECHNIQUE_MIN_CELL = '4.2rem';
export const focusTechniqueCellSx = (colors) => techniqueCellSxFor(colors, '0.75rem');

// La conferma delle ripetizioni insolite
export const focusRepsConfirmProps = (colors) => ({
  rootSx: DIALOG_ROOT_SX,
  paperSx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, overflowWrap: 'anywhere' },
  titleSx: { color: colors.text },
  actionsSx: DIALOG_ACTIONS_WRAP_SX,
  cancelSx: { color: colors.textSecondary },
  confirmSx: { color: colors.text },
});

// Come appare il modulo di correzione nella finestra «Serie fatte» del Focus
export const focusSetCorrectionAppearance = (colors) => ({
  // I due campi stanno affiancati finché c'è posto (6 rem l'uno: nella finestra a 320 px a dimensione normale ci stanno), poi uno sotto l'altro
  fieldSx: focusFieldSx(colors, '1.1rem', { flex: '1 1 6rem', minWidth: 0 }),
  rowSx: { flexWrap: 'wrap' },
  actionsSx: { flexWrap: 'wrap' },
  techniqueMinCell: '6rem',
  cancelSx: { color: colors.textSecondary, minHeight: 44 },
  saveSx: {
    minHeight: 44, bgcolor: colors.primary, color: colors.primaryContrast, boxShadow: 'none', '&:hover': { bgcolor: colors.primaryDark, boxShadow: 'none' },
    '&:disabled': { bgcolor: colors.bgElevated, color: colors.textSecondary },
  },
  techniqueCellSx: focusTechniqueCellSx(colors),
  confirm: focusRepsConfirmProps(colors),
});
