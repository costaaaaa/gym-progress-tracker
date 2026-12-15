import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DEFAULT_WEIGHT_UNIT, formatEstimateInUnit, isWeightUnit } from '../utils/weightUnit';
import { formatWeight } from '../utils/weightFormat';
import { percentRows } from '../utils/percentTable';
import { intlLocale } from '../i18n/format';
import { TABULAR, TITLE_FONT_FAMILY } from '../utils/fonts';

const NBSP = '\u00a0';

// Le celle: 16 px come ogni testo della pagina; le parole lunghe vanno a capo (anche «Ripetizioni circa» e i numeri con il testo al 200%)
// invece di far uscire la tabella dalla finestra
const CELL = { fontSize: '1rem', textAlign: 'left', py: 0.75, pr: 1, overflowWrap: 'anywhere', verticalAlign: 'baseline', '&:last-child': { pr: 0 } };
const ROW_BORDER = { borderBottom: 1, borderColor: 'divider' };

// La tabella delle percentuali del 1RM (#149), di sola lettura: in cima il 1RM stimato nell'unità dell'account, poi una riga per ogni
// percentuale con il carico e le ripetizioni circa. È solo il contenuto: la finestra che la ospita (Focus o Progressi) dà titolo e «Chiudi».
// Nessun colore suo: il testo eredita dalla finestra, le righe piccole e i filetti usano i grigi del tema (gli stessi che Focus chiama
// textSecondary e border), così si legge in chiaro e in scuro in entrambi i posti.
// `oneRmKg` è il 1RM in kg (come si salva), `equipment` l'attrezzo dell'esercizio (decide il passo del carico), `unit` l'unità mostrata.
export default function PercentTable({ oneRmKg, equipment, unit }) {
  const { t } = useTranslation();
  const shownUnit = isWeightUnit(unit) ? unit : DEFAULT_WEIGHT_UNIT;
  const locale = intlLocale();
  const load = (value) => `${formatWeight(value, locale, { unit: false })}${NBSP}${shownUnit}`;

  return (
    <Box>
      <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{t('progress.kind.oneRM')}</Typography>
      <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.75rem', lineHeight: 1.2, overflowWrap: 'anywhere' }}>
        {formatEstimateInUnit(oneRmKg, shownUnit, locale)}
      </Typography>
      <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mb: 2 }}>{t('percent_table.best_of_last')}</Typography>

      <Box component="table" aria-label={t('percent_table.table_label')} sx={{ width: '100%', borderCollapse: 'collapse', ...TABULAR }}>
        <thead>
          <Box component="tr" sx={ROW_BORDER}>
            <Box component="th" scope="col" sx={{ ...CELL, fontWeight: 700 }}>{t('percent_table.col_percent')}</Box>
            <Box component="th" scope="col" sx={{ ...CELL, fontWeight: 700 }}>{t('percent_table.col_load')}</Box>
            <Box component="th" scope="col" sx={{ ...CELL, fontWeight: 700 }}>{t('percent_table.col_reps')}</Box>
          </Box>
        </thead>
        <tbody>
          {percentRows(oneRmKg, equipment, shownUnit).map((row) => (
            <Box component="tr" key={row.percent} sx={ROW_BORDER}>
              <Box component="th" scope="row" sx={{ ...CELL, fontWeight: 400 }}>{`${row.percent}%`}</Box>
              <Box component="td" sx={{ ...CELL, fontWeight: 700 }}>{load(row.load)}</Box>
              <Box component="td" sx={CELL}>{row.reps}</Box>
            </Box>
          ))}
        </tbody>
      </Box>

      <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 1.5 }}>{t('percent_table.reps_estimate')}</Typography>
    </Box>
  );
}
