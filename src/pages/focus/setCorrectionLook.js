import { focusFieldSx } from './focusField';
import { focusTechniqueCellSx } from './TechniqueRow';
import { focusRepsConfirmProps } from './RepsConfirmDialog';

// Come appare il modulo di correzione di una serie (components/SetCorrectionForm) nella finestra «Serie fatte» del Focus
export const focusSetCorrectionLook = (colors) => ({
  fieldSx: focusFieldSx(colors, '1.1rem'),
  cancelSx: { color: colors.textSecondary, minHeight: 44 },
  saveSx: {
    minHeight: 44, bgcolor: colors.primary, color: colors.primaryContrast, boxShadow: 'none', '&:hover': { bgcolor: colors.primaryDark, boxShadow: 'none' },
    '&:disabled': { bgcolor: colors.bgElevated, color: colors.textSecondary },
  },
  techniqueCellSx: focusTechniqueCellSx(colors),
  confirm: focusRepsConfirmProps(colors),
});
