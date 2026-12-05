import { radius } from '../../theme/radius';
import { choiceSx } from '../../theme/choiceSx';
import { focusFieldSx } from './focusField';

// L'aspetto del Focus: tutti gli stili del Focus per la correzione di una serie stanno qui. Li usano il modulo
// (components/SetCorrectionForm, dalla finestra «Serie fatte») e gli involucri della riga della tecnica e della conferma delle
// ripetizioni (TechniqueRow.jsx, RepsConfirmDialog.jsx), che mettono i colori del Focus ai componenti comuni.

// Le celle della tecnica; la scelta ha anche il grassetto (la cella ha larghezza fissa)
export const focusTechniqueCellSx = (colors) => (selected) => ({
  fontSize: '0.75rem', ...choiceSx(colors, selected), ...(selected && { fontWeight: 700 }),
});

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
