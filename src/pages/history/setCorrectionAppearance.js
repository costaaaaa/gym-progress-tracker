import { choiceColors, techniqueCellSxFor } from '../../theme/choiceSx';

// Come appare il modulo di correzione di una serie (components/SetCorrectionForm) nella pagina di un allenamento: i campi, i
// bottoni e la conferma delle ripetizioni sono quelli del tema dell'app, tutto a 16 px, largo al massimo 480 px e a sinistra.
// La cella della tecnica è la scelta del tema, con il testo a 16 px.
export const historySetCorrectionAppearance = ({ palette }) => ({
  rootSx: { maxWidth: 480 },
  cancelSx: { minHeight: 44, fontSize: '1rem' },
  saveSx: { minHeight: 44, fontSize: '1rem' },
  techniqueCellSx: techniqueCellSxFor(choiceColors(palette), 16),
});
