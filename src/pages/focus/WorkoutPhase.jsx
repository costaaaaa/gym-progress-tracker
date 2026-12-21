import { useState, useRef } from 'react';
import {
  Container, Box, Typography, Button, ButtonBase, TextField, LinearProgress,
  IconButton, Chip, Alert, Dialog, DialogContent, DialogContentText, DialogActions, Fade, useTheme
} from '@mui/material';
import {
  Check as CheckIcon, Close as CloseIcon, Info as InfoIcon,
  History as HistoryIcon, Remove as RemoveIcon
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { focusFieldSx, FOCUS_FIELD_PADDING } from './focusField';
import { TABULAR } from '../../utils/fonts';
import ElapsedClock from './ElapsedClock';
import QuitDialog from './QuitDialog';
import { slotLabel } from './slotLabel';
import { MAX_WEIGHT, isValidReps, plannedSetAt, slotTarget, lastSessionSets, setStatus, setSlot } from '../../utils/focusSession';
import { DEFAULT_WEIGHT_UNIT, formatWeightInUnit, isWeightUnit, kgToDisplay, maxWeightInUnit, weightStepInUnit, weightUnitLabel } from '../../utils/weightUnit';
import { intlLocale, formatSetText } from '../../i18n/format';
import { muscleLabel, techniqueLabel } from '../../i18n/labels';
import { radius } from '../../theme/radius';
import ActionsMenu from './ActionsMenu';
import SetsDoneDialog from './SetsDoneDialog';
import PlatesDialog from './PlatesDialog';
import PercentDialog from './PercentDialog';
import RepsConfirmDialog from './RepsConfirmDialog';
import TechniqueRow from './TechniqueRow';
import SuggestedWeightLine from './SuggestedWeightLine';
import PlatesLine from './PlatesLine';
import { typedWeightShown } from './platesWords';
import { fieldInRow } from '../../theme/fieldInRow';
import FieldFitToText from '../../components/FieldFitToText';
import DialogTitleWithClose from '../../components/DialogTitleWithClose';
import { SHRINK_DIALOG_WRAP } from '../../theme/dialogActionsWrap';
import { TEXT_GROWTH } from '../../theme/textGrowth';
import { explanationText } from './suggestionWords';
import useDisableSuggested from './useDisableSuggested';
import { useAfterKeyboard, useFieldsAboveKeyboard } from './useKeyboard';

// Base dei campi peso e ripetizioni: 7,5 rem (120 px a dimensione normale, due campi stanno in 288 px)
const FIELD_BASIS_REM = 7.5;
const FIELD_IN_ROW = fieldInRow(FIELD_BASIS_REM);

// Segnaposto «a cedimento (min. 12)»: più piccolo (0,85 rem, a 200% il testo con due cifre è largo 276 px) e con meno padding ai lati.
// Due misure seguono TEXT_GROWTH, quindi a 100% il campo resta quello di prima:
//   - il padding laterale è i 14 px di MUI a 100% e scende fino a 2 px a 200%;
//   - la base della cella, nello shorthand `flex`, passa da 7,5 rem a 288 px a 200%: la cella non scende sotto quella larghezza,
//     da sola sulla riga o accanto al peso se ci stanno entrambi.
const FAILURE_SIDE_PADDING = `max(2px, calc(14px - ${TEXT_GROWTH}))`;
const FAILURE_PLACEHOLDER_SX = {
  '& input::placeholder': { fontSize: '0.85rem', fontWeight: 500 },
  '& .MuiOutlinedInput-input': { ...FOCUS_FIELD_PADDING, paddingLeft: FAILURE_SIDE_PADDING, paddingRight: FAILURE_SIDE_PADDING },
};

// Serie a cedimento: il campo delle ripetizioni non scende sotto la larghezza del segnaposto, qualunque siano il testo (min. 6, min. 12,
// nessun minimo), la lingua e la dimensione del carattere (FieldFitToText: lì c'è il come). Il resto è quello di prima: dove c'è posto
// il campo prende la sua parte come sempre; dove non basta, il peso, che non ha un minimo, prende quello che resta; se non ci stanno
// insieme vanno uno sotto l'altro. Oltre la larghezza utile della riga, per esempio un minimo a tre cifre a 200%, il segnaposto si
// taglia ma la pagina non scorre.
// Il carattere dell'elemento nascosto: il campo (1,2 rem) dà fontFamily e letterSpacing (in em, quindi calcolato su 1,2 rem) che il
// segnaposto eredita come lunghezza; l'elemento interno ha poi il corpo e il peso del segnaposto.
const FAILURE_BASIS = `max(${FIELD_BASIS_REM}rem, calc(${TEXT_GROWTH} * 18))`;
const FAILURE_RULER_SX = (theme) => ({
  fontSize: '1.2rem', fontFamily: theme.typography.fontFamily, letterSpacing: theme.typography.body1.letterSpacing,
  paddingLeft: FAILURE_SIDE_PADDING, paddingRight: FAILURE_SIDE_PADDING,
});
const FAILURE_RULER_TEXT_SX = { fontSize: '0.85rem', fontWeight: 500 };

// Diametro dei pallini delle serie (px): quelli del riscaldamento sono più piccoli; la colonna di un valore è larga almeno quanto il pallino allenante
const DOT_SIZE = 40;
const WARMUP_DOT_SIZE = 32;

export default function WorkoutPhase({
  currentExercise, currentExerciseIndex, totalExercises, currentSetIndex, totalSlotsForCurrentExercise,
  currentSlot, currentExerciseSets, canSwap, currentSkippedSets, lastSession, exerciseTransition, clockStart,
  weightInput, weightUnit, weightValid, onWeightChange, repsInput, onRepsChange, intensityTechniqueInput, onIntensityChange,
  onConfirmSet, onSkipSet, onSkipWarmup, onSkipExercise, canEditSession, onOpenPicker, onQuit,
  quitDialogOpen, onCloseQuitDialog, onConfirmQuit, totalCompletedSets,
  repsConfirmOpen, onCloseRepsConfirm, onConfirmReps, techniqueOn, suggestion, onUseSuggested, onDisableSuggested, onSuggestedOff, onEditSet, plates, percentOneRm
}) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const theme = useTheme();
  const [suggestedOpen, setSuggestedOpen] = useState(false);
  // Il suggerimento che la finestra sta spiegando: resta lo stesso mentre si chiude, anche se «Non suggerire più» l'ha tolto
  const [explained, setExplained] = useState(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [platesOpen, setPlatesOpen] = useState(false);
  const [percentOpen, setPercentOpen] = useState(false);
  const weightRef = useRef(null);
  const afterKeyboard = useAfterKeyboard();
  // Dai campi a «Conferma serie»: con un campo a fuoco e la tastiera aperta il blocco sta sopra la tastiera; lo spazio in fondo ne dà la corsa
  const fieldsRef = useRef(null);
  const confirmRef = useRef(null);
  const keyboardSpacerRef = useFieldsAboveKeyboard(fieldsRef, confirmRef);
  // Chi ha aperto la finestra «Dischi» con la riga sotto i campi (il bottone che aveva il fuoco); aperta da «⋯» è null, perché «⋯» c'è sempre.
  // La riga può sparire a finestra aperta (un bilanciere eliminato dall'editor): allora, uscita la finestra, il fuoco va al campo del peso
  const platesOpener = useRef(null);
  const openPlatesFromLine = () => { platesOpener.current = document.activeElement; setPlatesOpen(true); };
  const openPlatesFromMenu = () => { platesOpener.current = null; setPlatesOpen(true); };
  const platesExited = () => {
    const opener = platesOpener.current;
    platesOpener.current = null;
    if (opener && !opener.isConnected) weightRef.current?.focus();
  };
  const stopSuggesting = useDisableSuggested({ open: suggestedOpen, onDisable: onDisableSuggested, onClose: () => setSuggestedOpen(false), onSuggestedOff });
  const platesLineOn = Boolean(plates?.shown) && typedWeightShown(weightInput, isWeightUnit(weightUnit) ? weightUnit : DEFAULT_WEIGHT_UNIT) !== null;
  const target = slotTarget(currentExercise, currentSetIndex);
  const dotStatuses = Array.from({ length: Number(totalSlotsForCurrentExercise) || 0 }, (_, idx) => setStatus(idx, currentSetIndex, currentSkippedSets));
  const doneCount = dotStatuses.filter((status) => status === 'done').length;
  const skippedCount = dotStatuses.filter((status) => status === 'skipped').length;
  // Peso e ripetizioni sotto il pallino di ogni serie fatta (la serie con setNumber n sta sotto il pallino n−1)
  const dotSets = dotStatuses.map((status, idx) => (status === 'done' ? currentExerciseSets.find((set) => set.setNumber === idx + 1) : undefined));
  const doneSummary = skippedCount > 0
    ? t('focus.done_sets.aria_skipped', { done: doneCount, total: dotStatuses.length, count: skippedCount })
    : t('focus.done_sets.aria', { done: doneCount, total: dotStatuses.length });
  const doneValues = dotSets.filter(Boolean).map((set) => formatSetText(set.weight, set.reps, weightUnit));
  const doneSetsLabel = doneValues.length > 0 ? t('focus.done_sets.aria_values', { summary: doneSummary, values: doneValues.join(', ') }) : doneSummary;
  // «a cedimento (min. 6)» non entra nel campo a dimensione piena: segnaposto più piccolo e cella con la larghezza del suo testo
  const failureTarget = plannedSetAt(currentExercise, currentSetIndex)?.to_failure === true;
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: colors.bg, color: colors.text, display: 'flex', flexDirection: 'column' }}>
      {/* Tre colonne 44px minmax(0, 1fr) 44px: i due tasti laterali sono larghi uguale, quindi il testo centrale (contatore e orologio) sta
          al centro esatto dello schermo a ogni larghezza e con qualunque durata. Il centro non supera mai lo spazio fra i tasti: con il testo
          ingrandito va a capo prima del «·» (contatore e tempo restano interi; lo spazio dopo il «·» non si spezza, così il «·» resta con il
          tempo e il contatore, da solo sulla prima riga, è centrato esatto), così X e ••• non escono dallo schermo */}
      <Box sx={{ px: 1, py: 1, display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 44px', alignItems: 'center', columnGap: 0.5, borderBottom: `1px solid ${colors.border}` }}>
        <IconButton onClick={() => afterKeyboard(onQuit)} aria-label={t('focus.quit_aria')} sx={{ width: 44, height: 44, color: colors.textSecondary }}><CloseIcon /></IconButton>
        <Typography variant="caption" sx={{ ...TABULAR, textAlign: 'center', color: colors.textSecondary }}>
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{t('focus.exercise_of', { current: currentExerciseIndex + 1, total: totalExercises })}</Box>
          {' ·\u00a0'}
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}><ElapsedClock startTime={clockStart} /></Box>
        </Typography>
        <ActionsMenu currentSlot={currentSlot} canEditSession={canEditSession} canSwap={canSwap} canCorrect={currentExerciseSets.length > 0}
          canPlates={Boolean(plates)} onOpenPlates={openPlatesFromMenu} canPercent={percentOneRm > 0} onOpenPercent={() => setPercentOpen(true)}
          onSkipWarmup={onSkipWarmup} onSkipSet={onSkipSet} onSkipExercise={onSkipExercise} onCorrectSet={() => setDoneOpen(true)} onOpenPicker={onOpenPicker} />
      </Box>

      <LinearProgress variant="determinate" value={((currentExerciseIndex) / totalExercises) * 100} aria-label={t('focus.progress_aria')}
        sx={{ height: 3, bgcolor: colors.border, '& .MuiLinearProgress-bar': { bgcolor: colors.text } }} />

      <Fade in={exerciseTransition} timeout={300}>
        <Container maxWidth="sm" sx={{ py: 3, flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Chip label={muscleLabel(currentExercise.muscle_group)} size="small" sx={{ bgcolor: colors.bgElevated, color: colors.textSecondary, mb: 1, fontWeight: 500 }} />
            <Typography variant="h4" component="h1" tabIndex={-1} sx={{ fontWeight: 700, color: colors.text, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{currentExercise.exercise_name}</Typography>
            {currentExercise.notes && (
              <Alert severity="info" icon={<InfoIcon />}
                sx={{ mt: 2, bgcolor: colors.bgElevated, color: colors.textSecondary, '& .MuiAlert-icon': { color: colors.textSecondary }, border: `1px solid ${colors.border}`, borderRadius: radius.sm }}>
                {currentExercise.notes}
              </Alert>
            )}
          </Box>

          {/* Un solo bottone: i pallini sono disegno, lo stato lo dice il nome (il totale conta tutti i pallini a schermo,
              riscaldamento compreso). Apre le serie fatte */}
          <ButtonBase onClick={(e) => { const dots = e.currentTarget; afterKeyboard(() => { dots.focus(); setDoneOpen(true); }); }} aria-haspopup="dialog" aria-label={doneSetsLabel}
            sx={{ display: 'flex', justifyContent: 'center', alignContent: 'center', flexWrap: 'wrap', gap: 1.5, rowGap: 1, minHeight: 44, mb: 3, mx: 'auto', px: 1, borderRadius: radius.md }}>
            {dotStatuses.map((status, idx) => {
              const slot = setSlot(currentExercise, idx);
              const set = dotSets[idx];
              // Il riscaldamento ha pallini più piccoli (R1, R2) davanti a quelli delle serie allenanti
              const size = slot.isWarmup ? WARMUP_DOT_SIZE : DOT_SIZE;
              // Peso (nell'unità dell'utente, senza unità) e ripetizioni; se il peso mostrato è 0 (corpo libero) solo le ripetizioni
              const weight = set && kgToDisplay(set.weight, weightUnit) !== 0 ? formatWeightInUnit(set.weight, weightUnit, intlLocale(), { unit: false }) : null;
              return (
                <Box key={idx} aria-hidden="true" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'flex-start', minWidth: set ? DOT_SIZE : undefined }}>
                  {/* Il cerchio sta al centro di una fascia alta quanto il pallino allenante: il riscaldamento resta centrato rispetto agli altri */}
                  <Box sx={{ height: DOT_SIZE, display: 'flex', alignItems: 'center' }}>
                    <Box sx={{
                      width: size, height: size, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      border: `2px ${status === 'skipped' ? 'dashed' : 'solid'} ${status === 'done' ? colors.success : status === 'active' ? colors.text : colors.border}`,
                      bgcolor: status === 'done' ? colors.success : status === 'skipped' ? colors.bgElevated : 'transparent',
                      color: status === 'done' ? colors.onSuccess : status === 'active' ? colors.text : colors.textSecondary,
                      fontWeight: 700, fontSize: slot.isWarmup ? '0.75rem' : '0.875rem', transition: 'all 0.3s ease'
                    }}>
                      {status === 'done' ? <CheckIcon sx={{ fontSize: 18 }} /> : status === 'skipped' ? <RemoveIcon sx={{ fontSize: 18 }} /> : slotLabel(t, slot, 'dot')}
                    </Box>
                  </Box>
                  {set && (
                    <Box sx={{ mt: 0.5, fontSize: '0.8125rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2, whiteSpace: 'nowrap', color: colors.text }}>
                      {weight}<Box component="span" sx={{ color: colors.textSecondary }}>×</Box>{set.reps}
                    </Box>
                  )}
                </Box>
              );
            })}
          </ButtonBase>

          <Typography variant="subtitle2" component="p" sx={{ textAlign: 'center', color: colors.textSecondary, mb: 3 }}>
            {slotLabel(t, currentSlot, 'of')}
          </Typography>

          {(() => {
            const lastSets = lastSessionSets(lastSession, intlLocale(), (reps) => t('focus.last_reps', { count: reps }), weightUnit);
            if (lastSets.length === 0) return null;
            return (
              <Box sx={{
                display: 'flex', alignItems: 'flex-start', gap: 1, mb: 2, px: 1.5, py: 1,
                borderRadius: radius.md, bgcolor: colors.bgElevated, border: `1px solid ${colors.border}`
              }}>
                <HistoryIcon sx={{ fontSize: 18, color: colors.textSecondary, mt: 0.25 }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                    {t('focus.last_time')}
                  </Typography>
                  {/* Una chip per serie, con la tecnica sotto; evidenziata quella pari alla serie allenante in corso (nessuna in riscaldamento) */}
                  <Box role="list" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.5 }}>
                    {lastSets.map((set, idx) => {
                      const isCurrent = idx === currentSlot.workingIndex;
                      return (
                        <Box key={idx} role="listitem" aria-current={isCurrent ? 'true' : undefined} sx={{
                          px: 1, py: 0.5, borderRadius: '6px', bgcolor: colors.bgCard,
                          border: `1px solid ${isCurrent ? colors.text : colors.border}`,
                        }}>
                          <Typography variant="body2" sx={{ color: isCurrent ? colors.text : colors.textSecondary, fontWeight: isCurrent ? 700 : 600, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}>
                            {set.label}
                          </Typography>
                          {set.technique && (
                            <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block', lineHeight: 1.2, fontWeight: 600 }}>
                              {techniqueLabel(set.technique)}
                            </Typography>
                          )}
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              </Box>
            );
          })()}

          {/* Peso e ripetizioni stanno affiancati finché c'è posto per entrambi (base 7,5 rem: con il testo ingrandito non ci stanno più) e poi
              vanno uno sotto l'altro, a tutta larghezza */}
          <Box ref={fieldsRef} sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 2 }}>
            <TextField label={t('record.weight', { unit: weightUnitLabel(weightUnit) })} type="number" value={weightInput} onChange={(e) => onWeightChange(e.target.value)}
              fullWidth autoFocus inputRef={weightRef} inputProps={{ step: weightStepInUnit(weightUnit), min: 0, max: maxWeightInUnit(MAX_WEIGHT, weightUnit), inputMode: 'decimal' }}
              sx={focusFieldSx(colors, '1.2rem', FIELD_IN_ROW)} />
            <FieldFitToText text={failureTarget ? target : null} basis={failureTarget ? FAILURE_BASIS : FIELD_BASIS_REM}
              // Tetto del segnaposto nascosto: la riga non è più larga di 100vw meno i margini del Container, 16 px per lato sotto i
              // 600 px; sopra il Container è largo al massimo 600 px e il testo non supera la riga (il perché del tetto: FieldFitToText)
              maxTextWidth={`calc(100vw - 2 * ${theme.spacing(2)})`} rulerSx={FAILURE_RULER_SX} textSx={FAILURE_RULER_TEXT_SX}>
              {/* Vuoto a ogni serie: la scheda in grigio è solo un suggerimento, va scritta */}
              <TextField label={t('record.reps')} value={repsInput} onChange={(e) => onRepsChange(e.target.value)}
                placeholder={target}
                onFocus={(e) => e.target.select()}
                fullWidth inputProps={{ inputMode: 'numeric', pattern: '[0-9]*' }}
                sx={focusFieldSx(colors, '1.2rem', failureTarget && FAILURE_PLACEHOLDER_SX)} />
            </FieldFitToText>
          </Box>

          {/* I dischi (#149): una riga sola sotto i campi, con la coda del suggerimento (la sua spiegazione sta nella finestra «Dischi»).
              Con lo strumento spento, un attrezzo senza calcolatore, un bilanciere non ancora scelto (macchina, senza attrezzo) o il
              campo senza un peso valido maggiore di zero, resta la riga del peso suggerito (#235): il bottone di prima stava nel
              riquadro «Ultima volta» */}
          {platesLineOn && (
            <PlatesLine suggestion={suggestion} weightInput={weightInput} weightUnit={weightUnit} barKey={plates.barKey} plan={plates.plan} planIndex={plates.planIndex}
              onOpen={openPlatesFromLine} onUseSuggested={onUseSuggested} />
          )}
          {!platesLineOn && suggestion && (
            <SuggestedWeightLine suggestion={suggestion} weightInput={weightInput} weightUnit={weightUnit} onUse={onUseSuggested}
              onExplain={() => { setExplained(suggestion); setSuggestedOpen(true); }} />
          )}

          {/* Il riscaldamento non ha tecnica di intensità; con lo strumento spento la riga non c'è */}
          {!currentSlot.isWarmup && techniqueOn && <TechniqueRow value={intensityTechniqueInput} onChange={onIntensityChange} />}

          <Button ref={confirmRef} variant="contained" fullWidth size="large" startIcon={<CheckIcon />} onClick={onConfirmSet} disabled={!weightValid || !isValidReps(repsInput)}
            sx={{ py: 2.5, fontSize: '1.2rem', fontWeight: 700, letterSpacing: 1, bgcolor: colors.success, color: colors.onSuccess, borderRadius: radius.xl,
              boxShadow: 'none', '&:hover': { bgcolor: 'success.dark', boxShadow: 'none' },
              '&:disabled': { bgcolor: colors.bgElevated, color: colors.textSecondary }, mb: 2, transition: 'all 0.3s ease' }}>
            {t('focus.confirm_set')}
          </Button>

        </Container>
      </Fade>
      {/* Alto quanto la tastiera finché è aperta (lo dà useFieldsAboveKeyboard) */}
      <Box ref={keyboardSpacerRef} aria-hidden="true" />

      <SetsDoneDialog open={doneOpen} onClose={() => setDoneOpen(false)} exercise={currentExercise} sets={currentExerciseSets}
        weightUnit={weightUnit} techniqueOn={techniqueOn} onEditSet={onEditSet} />

      {/* Il peso è quello scritto nel campo: la finestra lo rilegge a ogni render e segue il campo, che può cambiare da solo a finestra
          aperta (arriva lo storico dopo una bozza ripresa) */}
      {plates && (
        <PlatesDialog open={platesOpen} onClose={() => setPlatesOpen(false)} weightInput={weightInput} weightUnit={weightUnit}
          barKey={plates.barKey} plan={plates.plan} planIndex={plates.planIndex} onChooseBar={plates.onChooseBar}
          suggestion={suggestion} onDisableSuggested={onDisableSuggested} onSuggestedOff={onSuggestedOff} onExited={platesExited} />
      )}

      {/* Il 1RM è quello delle sessioni passate (kg): le serie di questa sessione non lo cambiano */}
      {percentOneRm > 0 && (
        <PercentDialog open={percentOpen} onClose={() => setPercentOpen(false)} oneRmKg={percentOneRm} equipment={currentExercise.equipment}
          weightUnit={weightUnit} exerciseName={currentExercise.exercise_name} />
      )}

      <QuitDialog open={quitDialogOpen} onClose={onCloseQuitDialog} onConfirm={onConfirmQuit}
        title={t('focus.quit_title')} text={t('focus.quit_text', { count: totalCompletedSets })}
        stayLabel={t('focus.quit_continue')} exitLabel={t('focus.quit_exit')} destructive />

      {/* Spiegazione del peso suggerito. Se «Non suggerire più» ha tolto il bottone, il fuoco va al campo del peso */}
      <Dialog open={suggestedOpen} onClose={stopSuggesting.close} aria-labelledby="suggested-weight-title" sx={SHRINK_DIALOG_WRAP.rootSx}
        TransitionProps={{ onExited: () => {
          if (!suggestion) weightRef.current?.focus();
          stopSuggesting.afterExit();
        } }}
        PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, ...SHRINK_DIALOG_WRAP.paperSx } }}>
        <DialogTitleWithClose id="suggested-weight-title" onClose={stopSuggesting.close} blocked={stopSuggesting.busy} sx={{ color: colors.text }}>{t('focus.tools.suggested_weight.name')}</DialogTitleWithClose>
        <DialogContent>
          <DialogContentText sx={{ color: colors.textSecondary }}>
            {explained && explanationText(t, explained, weightUnit)}
          </DialogContentText>
          <Typography role="alert" sx={{ color: 'error.main', mt: stopSuggesting.error ? 1 : 0 }}>{stopSuggesting.error ? t('focus.tools.save_error') : ''}</Typography>
        </DialogContent>
        <DialogActions sx={SHRINK_DIALOG_WRAP.actionsSx}>
          {/* Occupato ma non disabilitato: il fuoco resta sul bottone e dopo un errore si riprova da lì */}
          <Button onClick={stopSuggesting.disable} aria-disabled={stopSuggesting.busy} aria-busy={stopSuggesting.busy} sx={{ color: colors.textSecondary, minHeight: 44, '&[aria-disabled="true"]': { opacity: 0.5 } }}>{t('focus.suggested.disable')}</Button>
          <Button onClick={stopSuggesting.close} disabled={stopSuggesting.busy} sx={{ color: colors.text, minHeight: 44 }}>{t('focus.suggested.ok')}</Button>
        </DialogActions>
      </Dialog>

      <RepsConfirmDialog open={repsConfirmOpen} reps={repsInput} onClose={onCloseRepsConfirm} onConfirm={onConfirmReps} />
    </Box>
  );
}
