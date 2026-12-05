import { choiceSx } from '../../theme/choiceSx';

// Come appare il modulo di correzione di una serie (components/SetCorrectionForm) nella pagina di un allenamento: i campi, i
// bottoni e la conferma delle ripetizioni sono quelli del tema dell'app, tutto a 16 px, largo al massimo 480 px e a sinistra.
// La cella della tecnica è la scelta del tema (choiceSx), con il testo a 16 px.
export const historySetCorrectionAppearance = ({ palette }) => {
  const colors = {
    primary: palette.primary.main, primaryText: palette.primary.text, textSecondary: palette.text.secondary, fieldBorder: palette.fieldBorder,
  };
  return {
    rootSx: { maxWidth: 480 },
    cancelSx: { minHeight: 44, fontSize: 16 },
    saveSx: { minHeight: 44, fontSize: 16 },
    techniqueCellSx: (selected) => ({ ...choiceSx(colors, selected), fontSize: 16, ...(selected && { fontWeight: 700 }) }),
  };
};
