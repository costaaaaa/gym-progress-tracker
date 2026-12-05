import { alpha } from '@mui/material/styles';
import { CHIP_FONT } from '../utils/fonts';

// Stile di una scelta che si preme (cella della tecnica, etichetta del giorno): carattere dei chip, bordo sempre da 1 px.
// La scelta si vede dal colore, dallo sfondo e dal bordo ispessito da un'ombra interna: il peso del testo è lo stesso
// in entrambi gli stati, perché il grassetto è più largo e farebbe crescere (o andare a capo) un'etichetta a larghezza libera.
// Una cella a larghezza fissa può avere anche il grassetto sulla scelta (techniqueCellSxFor).
export const choiceSx = (colors, selected) => ({
  ...CHIP_FONT,
  color: selected ? colors.primaryText : colors.textSecondary,
  border: `1px solid ${selected ? colors.primary : colors.fieldBorder}`,
  boxShadow: selected ? `inset 0 0 0 1px ${colors.primary}` : 'none',
  bgcolor: selected ? alpha(colors.primary, 0.12) : 'transparent',
});

// I colori che servono a choiceSx, presi dalla palette del tema
export const choiceColors = (palette) => ({
  primary: palette.primary.main,
  // Rosso quando è il colore di un testo; `primary` resta per gli sfondi
  primaryText: palette.primary.text,
  textSecondary: palette.text.secondary,
  fieldBorder: palette.fieldBorder,
});

// Cella della tecnica di intensità: la scelta con il testo della dimensione data e, a larghezza fissa, il grassetto
export const techniqueCellSxFor = (colors, fontSize) => (selected) => ({
  ...choiceSx(colors, selected), fontSize, ...(selected && { fontWeight: 700 }),
});
