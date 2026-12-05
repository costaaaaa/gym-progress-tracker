import { alpha } from '@mui/material/styles';
import { CHIP_FONT } from '../../utils/fonts';

// Come appare il modulo di correzione di una serie (components/SetCorrectionForm) nella pagina di un allenamento: i campi, i
// bottoni e la conferma delle ripetizioni sono quelli del tema dell'app, tutto a 16 px, largo al massimo 480 px e a sinistra.
// La cella della tecnica ha il carattere dei chip e i colori del tema (chiaro e scuro).
export const STORICO_SET_CORRECTION_LOOK = {
  rootSx: { maxWidth: 480 },
  cancelSx: { minHeight: 44, fontSize: 16 },
  saveSx: { minHeight: 44, fontSize: 16 },
  techniqueCellSx: (selected) => ({
    ...CHIP_FONT,
    fontSize: 16,
    color: selected ? 'primary.text' : 'text.secondary',
    border: '1px solid',
    borderColor: selected ? 'primary.main' : 'fieldBorder',
    boxShadow: selected ? (theme) => `inset 0 0 0 1px ${theme.palette.primary.main}` : 'none',
    bgcolor: selected ? (theme) => alpha(theme.palette.primary.main, 0.12) : 'transparent',
    ...(selected && { fontWeight: 700 }),
  }),
};
