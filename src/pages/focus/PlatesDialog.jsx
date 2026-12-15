import { useId, useState } from 'react';
import { visuallyHidden } from '@mui/utils';
import { Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useFocusColors } from './useFocusColors';
import SettingDialog from '../../components/SettingDialog';
import PlateSetupOptions from '../../components/Focus/PlateSetupOptions';
import usePlateSetupForm from '../../hooks/usePlateSetupForm';
import { PLATES_BY_UNIT, readPlateSetup } from '../../utils/plates';
import { DEFAULT_WEIGHT_UNIT, formatWeightInUnit, isWeightUnit } from '../../utils/weightUnit';
import { formatWeight } from '../../utils/weightFormat';
import { intlLocale } from '../../i18n/format';
import { explanationText } from './suggestionWords';
import { platesFor, platesSentence, plateTokens, typedWeightShown } from './platesWords';
import useDisableSuggested from './useDisableSuggested';
import { TITLE_FONT_FAMILY } from '../../utils/fonts';
import { LINK_BUTTON, flushTextButton } from '../../utils/buttonStyles';
import { DIALOG_TEXT_SX } from '../../theme/dialogActionsWrap';
import { radius } from '../../theme/radius';

const NBSP = ' ';

// Il disegno del mezzo bilanciere: unità del disegno (il disegno si scala a tutta la larghezza che c'è, senza superarla). Il disco più
// pesante è alto 68; l'altezza cala con la radice del peso, così un 1,25 si vede ancora.
const DRAWN_MAX = 8;
const SLOT = 32;
const PLATE_WIDTH = 14;
const BAR_START = 22;
const CENTER_Y = 36;
const HEIGHT_MIN = 20;
const HEIGHT_RANGE = 48;
const LABEL_Y = 86;
const MORE_WIDTH = 30;

const plateHeight = (plate, unit) => HEIGHT_MIN + HEIGHT_RANGE * (plate / PLATES_BY_UNIT[unit][0]) ** 0.8;

// Il mezzo bilanciere con i dischi dal più vicino al centro (il più grande) in fuori, e il peso sotto ogni disco. Decorativo: il riquadro
// che lo contiene lo dice a parole. Il disegno mostra al massimo DRAWN_MAX dischi; gli altri sono un «+N» accanto all'ultimo.
// Solo grigi del tema: il colore del testo con più o meno opacità, così si legge in chiaro e in scuro.
function BarDrawing({ plates, unit, label, colors }) {
  const drawn = plates.slice(0, DRAWN_MAX);
  const more = plates.length - drawn.length;
  const barEnd = BAR_START + drawn.length * SLOT;
  const width = barEnd + (more > 0 ? MORE_WIDTH : 0);
  const heaviest = PLATES_BY_UNIT[unit][0];
  return (
    <Box component="svg" viewBox={`0 0 ${width} ${LABEL_Y + 6}`} aria-hidden="true" focusable="false"
      sx={{ display: 'block', width: '100%', maxWidth: width, height: 'auto', my: 1 }}>
      <rect x="0" y={CENTER_Y - 3} width={barEnd} height="6" rx="1" fill={colors.text} fillOpacity="0.3" />
      <rect x="8" y={CENTER_Y - 20} width="4" height="40" rx="1" fill={colors.text} fillOpacity="0.45" />
      {drawn.map((plate, i) => {
        const height = plateHeight(plate, unit);
        const x = BAR_START + i * SLOT;
        return (
          <g key={i}>
            <rect data-plate={plate} x={x} y={CENTER_Y - height / 2} width={PLATE_WIDTH} height={height} rx="2"
              fill={colors.text} fillOpacity={0.35 + 0.45 * (plate / heaviest) ** 0.8} />
            <text x={x + PLATE_WIDTH / 2} y={LABEL_Y} textAnchor="middle" fontSize="14" fill={colors.textSecondary}>{label(plate)}</text>
          </g>
        );
      })}
      {more > 0 && <text x={barEnd + 2} y={CENTER_Y + 5} fontSize="15" fontWeight="700" fill={colors.text}>{`+${more}`}</text>}
    </Box>
  );
}

// La finestra «Dischi» (si apre dalla riga sotto i campi della serie e dal menu «⋯» di Focus): i dischi da caricare per lato per il peso
// scritto nel campo della serie, col bilanciere di questo esercizio (`barKey`, già deciso da chi la apre: la scelta dell'esercizio o il
// predefinito dell'attrezzo). Si può cambiare bilanciere (`onChooseBar(chiave)`) e aprire «Bilancieri e dischi», le stesse preferenze
// dell'Account, con «Annulla» e «Salva». Se la serie in corso ha un suggerimento (`suggestion`), sotto c'è la sezione «Perché», con
// «Non suggerire più» (`onDisableSuggested` dice se è riuscito; l'avviso `onSuggestedOff` parte a finestra uscita). `onExited`, se c'è,
// parte a finestra uscita, prima dell'avviso.
// `plan` e `planIndex`: il piano dei dischi dell'esercizio e la posizione della serie in corso fra le allenanti (-1 in riscaldamento). Se i
// dischi mostrati sono quelli del piano e non i più grandi, una riga sotto il riquadro lo dice.
// La finestra segue il campo: il peso (`weightInput`) si rilegge a ogni render, quindi se il campo cambia a finestra aperta (arriva lo
// storico dopo una bozza ripresa) i dischi si ricalcolano. Il riquadro «Per lato» è una regione live: chi usa il lettore di schermo
// sente il cambio con la scelta del bilanciere, il salvataggio delle preferenze o il campo che cambia; nessuno scrive nel campo mentre
// la finestra, modale, è aperta. Il nome del riquadro è la frase a parole («Per lato: 3 da 20 kg, 1 da 5 kg»): è anche la descrizione
// della finestra, così all'apertura si sentono i dischi e non solo il titolo. L'elenco scritto con i «·» e il disegno sono muti.
export default function PlatesDialog({ open, onClose, weightInput, weightUnit, barKey, plan, planIndex, onChooseBar, suggestion, onDisableSuggested, onSuggestedOff, onExited }) {
  const { t, i18n } = useTranslation();
  const { colors } = useFocusColors();
  const { user } = useAuth();
  const form = usePlateSetupForm();
  const ids = useId();
  const [editing, setEditing] = useState(false);
  const stopSuggesting = useDisableSuggested({ open, onDisable: onDisableSuggested, onClose, onSuggestedOff });
  // Il suggerimento che la sezione spiega: resta lo stesso mentre la finestra si chiude, anche se «Non suggerire più» l'ha tolto.
  // Alla riapertura riparte da quello della serie (nessuno, se la serie non ne ha: uscendo non si vede quello di una precedente).
  // Stesso schema dell'hook: lo stato si aggiorna durante il render, senza ref letti e scritti
  const [wasOpen, setWasOpen] = useState(open);
  const [lastSuggestion, setLastSuggestion] = useState(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setLastSuggestion(suggestion ?? null);
  } else if (suggestion && suggestion !== lastSuggestion) {
    setLastSuggestion(suggestion);
  }
  const explained = suggestion ?? (open ? null : lastSuggestion);

  const unit = isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT;
  const number = (n) => formatWeight(n, i18n.language, { unit: false });
  const withUnit = (n) => `${number(n)}${NBSP}${unit}`;
  const { bars } = readPlateSetup(user?.plate_setup, unit);
  const barName = (bar) => (bar.custom ? bar.name : t(`plates.bar.${bar.key}`));
  // Il peso del campo, nell'unità mostrata. Vuoto, non valido o zero: non c'è un peso da caricare. Il ripiego di platesFor su «Senza
  // bilanciere» non si raggiunge (chi apre la finestra passa un `barKey` già risolto con exerciseBar): resta come protezione
  const weight = typedWeightShown(weightInput, unit);
  const { bar, result, byPlan } = platesFor(user?.plate_setup, unit, barKey, weight, { plan, index: planIndex });
  const noBar = bar.key === 'none';

  const sentence = platesSentence(t, result, number, unit);
  const written = plateTokens(result?.plates ?? [], number);

  const BOLD = { fontWeight: 700, color: colors.text, fontSize: '1.125rem', overflowWrap: 'anywhere' };
  const openEditor = (event) => {
    // Alcuni browser non danno il fuoco al tocco: la finestra ricorda dov'era il fuoco e lì lo riporta
    event.currentTarget.focus();
    form.reset();
    setEditing(true);
  };
  const saveEditor = async () => {
    if (await form.save()) setEditing(false);
  };

  return (
    <>
      <Dialog open={open} onClose={stopSuggesting.close} aria-labelledby={`${ids}-title`} aria-describedby={`${ids}-sentence`} fullWidth maxWidth="xs"
        TransitionProps={{ onExited: () => { onExited?.(); stopSuggesting.afterExit(); } }}
        PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, ...DIALOG_TEXT_SX } }}>
        <DialogTitle id={`${ids}-title`} sx={{ color: colors.text }}>{t('focus.plates.title')}</DialogTitle>
        <DialogContent>
          {weight !== null && (
            <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.75rem', lineHeight: 1.2, color: colors.text, overflowWrap: 'anywhere' }}>
              {withUnit(weight)}
            </Typography>
          )}
          <Typography sx={{ fontSize: '1rem', color: colors.textSecondary, mb: 2, overflowWrap: 'anywhere' }}>
            {noBar ? barName(bar) : t('focus.plates.bar_line', { name: barName(bar), weight: withUnit(bar.weight) })}
          </Typography>

          {/* La regione live: il nome è la frase a parole (nascosta alla vista), il resto è scritto e muto per il lettore di schermo.
              Il nome nasce con la regione, quindi anche vuoto il riquadro c'è sempre */}
          <Box role="group" aria-live="polite" aria-labelledby={`${ids}-sentence`}
            sx={{ bgcolor: colors.bgElevated, border: `1px solid ${colors.border}`, borderRadius: radius.lg, px: 1.5, py: 1.25, mb: 2 }}>
            <Box id={`${ids}-sentence`} sx={visuallyHidden}>{sentence}</Box>
            <Box aria-hidden="true">
              <Typography sx={{ fontSize: '1rem', color: colors.textSecondary }}>{t('focus.plates.per_side')}</Typography>
              {result === null && <Typography sx={{ fontSize: '1rem', color: colors.textSecondary, mt: 0.5 }}>{t('focus.plates.empty')}</Typography>}
              {result?.status === 'plates' && (
                <>
                  <BarDrawing plates={result.plates} unit={unit} colors={colors} label={number} />
                  <Typography sx={BOLD}>{written.join(' · ')}</Typography>
                </>
              )}
              {result && result.status !== 'plates' && <Typography sx={{ ...BOLD, mt: 0.5 }}>{sentence}</Typography>}
            </Box>
            {result && result.missing > 0 && (
              <Box sx={{ mt: 1 }}>
                <Typography sx={{ fontSize: '1rem', color: colors.textSecondary }}>
                  {t('focus.plates.with_these', { weight: withUnit(Math.round((weight - result.missing) * 100) / 100) })}
                </Typography>
                <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: colors.warningText }}>{t('focus.plates.missing', { weight: withUnit(result.missing) })}</Typography>
              </Box>
            )}
          </Box>

          {/* Fuori dalla regione che si annuncia: dice perché i dischi non sono i più grandi, senza che il lettore di schermo la ripeta */}
          {byPlan && <Typography sx={{ fontSize: '1rem', color: colors.textSecondary, mt: -1, mb: 2, overflowWrap: 'anywhere' }}>{t('focus.plates.planned_note')}</Typography>}

          <TextField select fullWidth label={t('focus.plates.bar_label')} value={bar.key} onChange={(e) => onChooseBar(e.target.value)}
            InputLabelProps={{ sx: { fontSize: '1rem' } }}
            SelectProps={{ MenuProps: { slotProps: { paper: { sx: { maxWidth: 'calc(100vw - 32px)' } } } } }}
            sx={{ '& .MuiSelect-select': { whiteSpace: 'normal', overflowWrap: 'anywhere', minHeight: 44, display: 'flex', alignItems: 'center', boxSizing: 'border-box' } }}>
            {bars.map((option) => (
              <MenuItem key={option.key} value={option.key} sx={{ minHeight: 44, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                {option.key === 'none' ? barName(option) : t('focus.plates.bar_option', { name: barName(option), weight: withUnit(option.weight) })}
              </MenuItem>
            ))}
          </TextField>

          <ButtonBase onClick={openEditor} aria-haspopup="dialog" sx={[LINK_BUTTON, { mt: 1, borderRadius: radius.sm, textAlign: 'left', color: colors.text }]}>
            {t('plates.title')}
          </ButtonBase>

          {/* Con la riga unica «Perché?» non è più nella schermata: la spiegazione del suggerimento sta qui */}
          {explained && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="h3" sx={{ fontSize: '1rem', fontWeight: 700, color: colors.text }}>
                {explained.suggestedKg === null ? t('focus.tools.suggested_weight.name') : t('focus.plates.why_title', { weight: formatWeightInUnit(explained.suggestedKg, unit, intlLocale()) })}
              </Typography>
              <Typography sx={{ fontSize: '1rem', color: colors.textSecondary, mt: 0.5 }}>{explanationText(t, explained, unit)}</Typography>
              <Typography role="alert" sx={{ color: 'error.main', mt: stopSuggesting.error ? 1 : 0 }}>{stopSuggesting.error ? t('focus.tools.save_error') : ''}</Typography>
              {/* Occupato ma non disabilitato: il fuoco resta sul bottone e dopo un errore si riprova da lì */}
              <Button onClick={stopSuggesting.disable} aria-disabled={stopSuggesting.busy} aria-busy={stopSuggesting.busy}
                sx={{ color: colors.textSecondary, ...flushTextButton('left'), '&[aria-disabled="true"]': { opacity: 0.5 } }}>{t('focus.suggested.disable')}</Button>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={stopSuggesting.close} disabled={stopSuggesting.busy} sx={{ color: colors.text, minHeight: 44 }}>{t('common.close')}</Button>
        </DialogActions>
      </Dialog>

      <SettingDialog open={editing} title={t('plates.title')} onClose={() => setEditing(false)} onSave={saveEditor} saving={form.saving}>
        <PlateSetupOptions form={form} />
      </SettingDialog>
    </>
  );
}
