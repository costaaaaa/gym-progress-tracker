import { Box, ButtonBase } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SELECTABLE_TECHNIQUES } from '../utils/intensityTechniques';
import { techniqueLabel, techniqueShortLabel } from '../i18n/labels';
import { radius } from '../theme/radius';

// Riga della tecnica di intensità: celle uguali, quattro per riga (due nella correzione di una serie, dove lo spazio è la
// metà), una sola scelta; un altro tocco sulla scelta la toglie.
// Il testo è corto per stare su una riga a 320 px; il nome per i lettori di schermo è quello intero.
// `cellSx(selected)`: colori, carattere e dimensione del testo di una cella, scelti da chi la usa (Focus o resto dell'app).
// `minCell`: larghezza minima di una cella (una lunghezza CSS in rem); con lei le celle vanno a capo in più righe quando il testo
// ingrandito non sta più in `columns` colonne, ma non diventano mai più di `columns`. Senza, le colonne sono sempre `columns`.
const GAP_PX = 6;

export default function TechniqueRow({ value, onChange, columns = 4, cellSx, minCell }) {
  const { t } = useTranslation();
  // La cella non è mai più stretta della sua quota di `columns` colonne: così non si aggiungono colonne quando c'è spazio
  const share = `calc((100% - ${(columns - 1) * GAP_PX}px) / ${columns})`;
  const gridTemplateColumns = minCell ? `repeat(auto-fit, minmax(max(${minCell}, ${share}), 1fr))` : `repeat(${columns}, minmax(0, 1fr))`;
  return (
    <Box role="group" aria-label={t('focus.technique')}
      sx={{ display: 'grid', gridTemplateColumns, gap: 0.75, mb: 3 }}>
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
}
