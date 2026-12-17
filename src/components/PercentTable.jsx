import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DEFAULT_WEIGHT_UNIT, formatEstimateInUnit, isWeightUnit } from '../utils/weightUnit';
import { formatWeight } from '../utils/weightFormat';
import { percentRows } from '../utils/percentTable';
import { intlLocale } from '../i18n/format';
import { TABULAR, TITLE_FONT_FAMILY } from '../utils/fonts';

const NBSP = '\u00a0';

// Le celle: 16 px come ogni testo della pagina. Un numero con il suo segno % o la sua unità non va mai a capo a metà (10 / 0%, 93 / ,5 si
// leggerebbero male): le celle dei dati restano su una riga, le intestazioni di colonna vanno a capo fra le parole. Con il testo
// ingrandito la tabella può essere più larga della finestra: scorre in orizzontale nel suo riquadro (WCAG 1.4.10, tabella di dati).
const CELL = { fontSize: '1rem', textAlign: 'left', py: 0.75, pr: 0.75, overflowWrap: 'normal', verticalAlign: 'baseline', '&:last-child': { pr: 0 } };
const HEAD = { ...CELL, fontWeight: 700, whiteSpace: 'normal' };
const DATA = { ...CELL, whiteSpace: 'nowrap' };
// Il valore in cima resta a 1,75 rem. Può andare a capo solo fra il numero e l'unità (fra i due c'è uno spazio normale, dentro il numero
// non c'è nessun punto di a capo, nemmeno dove le migliaia sono separate da uno spazio non separabile): «199,5» su una riga e «kg» sotto.
const VALUE = { fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.75rem', lineHeight: 1.2, overflowWrap: 'normal' };
const ROW_BORDER = { borderBottom: 1, borderColor: 'divider' };

// La tabella delle percentuali del 1RM (#149), di sola lettura: in cima il 1RM stimato nell'unità dell'account, poi una riga per ogni
// percentuale con il carico e le ripetizioni circa. È solo il contenuto: la finestra che la ospita (Focus o Progressi) dà titolo e X di chiusura.
// Nessun colore suo: il testo eredita dalla finestra, le note e i filetti usano i grigi del tema (gli stessi che Focus chiama
// textSecondary e border), così si legge in chiaro e in scuro in entrambi i posti.
// `oneRmKg` è il 1RM in kg (come si salva), `equipment` l'attrezzo dell'esercizio (decide il passo del carico), `unit` l'unità mostrata.
export default function PercentTable({ oneRmKg, equipment, unit }) {
  const { t } = useTranslation();
  const shownUnit = isWeightUnit(unit) ? unit : DEFAULT_WEIGHT_UNIT;
  const locale = intlLocale();
  const load = (value) => `${formatWeight(value, locale, { unit: false })}${NBSP}${shownUnit}`;
  // La stima arriva già formattata, con l'unità dopo l'ultimo spazio non separabile (i precedenti sono le migliaia, in en-ZA o en-SE):
  // si cambia quello, non il primo. Senza un valore valido è «—», senza unità.
  const estimate = formatEstimateInUnit(oneRmKg, shownUnit, locale);
  const unitAt = estimate.lastIndexOf(NBSP);
  const topValue = unitAt < 0 ? estimate : `${estimate.slice(0, unitAt)} ${estimate.slice(unitAt + 1)}`;

  return (
    <Box>
      <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{t('progress.kind.oneRM')}</Typography>
      <Typography sx={VALUE}>
        {topValue}
      </Typography>
      <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mb: 2 }}>{t('percent_table.best_of_last')}</Typography>

      <Box role="region" tabIndex={0} aria-label={t('percent_table.region_label')}
        sx={{ overflowX: 'auto', '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: '-2px' } }}>
        <Box component="table" aria-label={t('percent_table.table_label')} sx={{ width: '100%', borderCollapse: 'collapse', ...TABULAR }}>
          <thead>
            <Box component="tr" sx={ROW_BORDER}>
              <Box component="th" scope="col" sx={HEAD}>{t('percent_table.col_percent')}</Box>
              <Box component="th" scope="col" sx={HEAD}>{t('percent_table.col_load')}</Box>
              <Box component="th" scope="col" sx={HEAD}>{t('percent_table.col_reps')}</Box>
            </Box>
          </thead>
          <tbody>
            {percentRows(oneRmKg, equipment, shownUnit).map((row) => (
              <Box component="tr" key={row.percent} sx={ROW_BORDER}>
                <Box component="th" scope="row" sx={{ ...DATA, fontWeight: 400 }}>{`${row.percent}%`}</Box>
                <Box component="td" sx={{ ...DATA, fontWeight: 700 }}>{load(row.load)}</Box>
                <Box component="td" sx={DATA}>{row.reps}</Box>
              </Box>
            ))}
          </tbody>
        </Box>
      </Box>

      <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 1.5 }}>{t('percent_table.reps_estimate')}</Typography>
    </Box>
  );
}
