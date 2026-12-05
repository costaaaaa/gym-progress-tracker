import { radius } from '../../theme/radius';
import { techniqueCellSx } from '../../theme/choiceSx';
import { focusFieldSx } from './focusField';

// L'aspetto che il Focus dà ai componenti comuni: la riga della tecnica e la conferma delle ripetizioni (TechniqueRow.jsx e
// RepsConfirmDialog.jsx, usate durante l'allenamento e nella correzione) e il modulo di correzione di una serie
// (components/SetCorrectionForm, dalla finestra «Serie fatte»).

// Le celle della tecnica
export const focusTechniqueCellSx = (colors) => techniqueCellSx(colors, '0.75rem');

// La conferma delle ripetizioni insolite
export const focusRepsConfirmProps = (colors) => ({
  paperSx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl },
  titleSx: { color: colors.text },
  cancelSx: { color: colors.textSecondary },
  confirmSx: { color: colors.text },
});

// Come appare il modulo di correzione nella finestra «Serie fatte» del Focus
export const focusSetCorrectionAppearance = (colors) => ({
  fieldSx: focusFieldSx(colors, '1.1rem'),
  cancelSx: { color: colors.textSecondary, minHeight: 44 },
  saveSx: {
    minHeight: 44, bgcolor: colors.primary, color: colors.primaryContrast, boxShadow: 'none', '&:hover': { bgcolor: colors.primaryDark, boxShadow: 'none' },
    '&:disabled': { bgcolor: colors.bgElevated, color: colors.textSecondary },
  },
  techniqueCellSx: focusTechniqueCellSx(colors),
  confirm: focusRepsConfirmProps(colors),
});
