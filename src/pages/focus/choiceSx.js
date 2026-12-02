import { alpha } from '@mui/material/styles';
import { CHIP_FONT } from '../../utils/fonts';

// Stile di una scelta che si preme (cella della tecnica, etichetta del giorno): carattere dei chip, bordo sempre da 1 px.
// La scelta si vede dal colore, dallo sfondo e dal bordo ispessito da un'ombra interna: il peso del testo è lo stesso
// in entrambi gli stati, perché il grassetto è più largo e farebbe crescere (o andare a capo) un'etichetta a larghezza libera.
// Chi ha una cella a larghezza fissa può aggiungere il grassetto alla scelta (TechniqueRow).
export const choiceSx = (colors, selected) => ({
  ...CHIP_FONT,
  color: selected ? colors.primaryText : colors.textSecondary,
  border: `1px solid ${selected ? colors.primary : colors.fieldBorder}`,
  boxShadow: selected ? `inset 0 0 0 1px ${colors.primary}` : 'none',
  bgcolor: selected ? alpha(colors.primary, 0.12) : 'transparent',
});
