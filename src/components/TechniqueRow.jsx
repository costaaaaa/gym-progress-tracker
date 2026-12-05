import { Box, ButtonBase } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SELECTABLE_TECHNIQUES } from '../utils/intensityTechniques';
import { techniqueLabel, techniqueShortLabel } from '../i18n/labels';
import { radius } from '../theme/radius';

// Riga della tecnica di intensità: celle uguali, quattro per riga (due nella correzione di una serie, dove lo spazio è la
// metà), una sola scelta; un altro tocco sulla scelta la toglie.
// Il testo è corto per stare su una riga a 320 px; il nome per i lettori di schermo è quello intero.
// `cellSx(selected)`: colori, carattere e dimensione del testo di una cella, scelti da chi la usa (Focus o resto dell'app).
// `minCell`: larghezza minima di una cella (in rem, es. '4.2rem'); con lei, quando il testo ingrandito non sta più in `columns`
// colonne, le celle passano a metà delle colonne e poi a una sola (4 → 2 → 1). A dimensione normale le colonne sono `columns`, come
// senza `minCell`. Si decide con una container query: rem vale come il testo della pagina, quindi la larghezza della riga in rem
// si restringe quando il testo cresce. A 320 px e dimensione normale quattro celle da 4,2 rem stanno (286,8 px su 288).
const GAP_PX = 6;

const columnSteps = (columns, minCell) => {
  const min = parseFloat(minCell);
  const rules = {};
  for (let k = columns; k > 1; k = Math.ceil(k / 2)) {
    // Sotto la larghezza che serve a `k` colonne (celle da `min` rem e spazi da 6 px) si passa alla metà delle colonne
    rules[`@container (max-width: calc(${k * min}rem + ${(k - 1) * GAP_PX}px - 0.01px))`] = { gridTemplateColumns: `repeat(${Math.ceil(k / 2)}, minmax(0, 1fr))` };
  }
  return rules;
};

export default function TechniqueRow({ value, onChange, columns = 4, cellSx, minCell }) {
  const { t } = useTranslation();
  const grid = { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 0.75, mb: 3 };
  const cells = (
    <Box role="group" aria-label={t('focus.technique')} sx={minCell ? { ...grid, mb: 0, ...columnSteps(columns, minCell) } : grid}>
      {SELECTABLE_TECHNIQUES.map((tech) => {
        const selected = value === tech;
        return (
          <ButtonBase key={tech} aria-pressed={selected} aria-label={techniqueLabel(tech)} onClick={() => onChange(selected ? '' : tech)}
            sx={{
              minHeight: 44, minWidth: 0, px: 0.25, borderRadius: radius.md, whiteSpace: 'nowrap', textAlign: 'center',
              ...cellSx?.(selected),
            }}>
            {techniqueShortLabel(tech)}
          </ButtonBase>
        );
      })}
    </Box>
  );
  return minCell ? <Box sx={{ containerType: 'inline-size', mb: 3 }}>{cells}</Box> : cells;
}
