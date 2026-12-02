import { Box, ButtonBase } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { SELECTABLE_TECHNIQUES } from '../../utils/intensityTechniques';
import { techniqueLabel, techniqueShortLabel } from '../../i18n/labels';
import { radius } from '../../theme/radius';
import { choiceSx } from './choiceSx';

// Riga della tecnica di intensità: celle uguali, quattro per riga (due nella correzione dentro una finestra, dove lo
// spazio è la metà), una sola scelta; un altro tocco sulla scelta la toglie.
// Il testo è corto per stare su una riga a 320 px; il nome per i lettori di schermo è quello intero.
export default function TechniqueRow({ value, onChange, columns = 4 }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  return (
    <Box role="group" aria-label={t('focus.technique')}
      sx={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 0.75, mb: 3 }}>
      {SELECTABLE_TECHNIQUES.map((tech) => {
        const selected = value === tech;
        return (
          <ButtonBase key={tech} aria-pressed={selected} aria-label={techniqueLabel(tech)} onClick={() => onChange(selected ? '' : tech)}
            sx={{
              minHeight: 44, minWidth: 0, px: 0.25, borderRadius: radius.md, whiteSpace: 'nowrap',
              fontSize: '0.75rem', textAlign: 'center', ...choiceSx(colors, selected), ...(selected && { fontWeight: 700 }),
            }}>
            {techniqueShortLabel(tech)}
          </ButtonBase>
        );
      })}
    </Box>
  );
}
