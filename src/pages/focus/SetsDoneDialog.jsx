import { useState } from 'react';
import { visuallyHidden } from '@mui/utils';
import { Box, ButtonBase, Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { slotLabel } from './slotLabel';
import SetCorrectionForm from '../../components/SetCorrectionForm';
import { focusSetCorrectionAppearance } from './focusAppearance';
import useSetCorrection from '../../hooks/useSetCorrection';
import { plannedSetAt, setSlot } from '../../utils/focusSession';
import { formatSetText } from '../../i18n/format';
import { techniqueLabel } from '../../i18n/labels';
import { radius } from '../../theme/radius';
import { DIALOG_TEXT_SX } from '../../theme/dialogActionsWrap';

// Le serie fatte dell'esercizio (le saltate non ci sono; dopo il salvataggio dell'allenamento mancano anche quelle senza id sul
// server), nell'ordine in cui sono state fatte; una alla volta si apre in modifica. Dopo il salvataggio dell'allenamento «Salva»
// aspetta il server (bottone occupato, errore nel modulo) e la finestra non si chiude finché non risponde.
// L'esito si legge qui dentro: la pagina dietro la finestra è nascosta ai lettori di schermo.
// `announcement` (facoltativo): testo letto dal lettore di schermo in una regione live dentro la finestra, perché la regione della
// pagina dietro è nascosta. La regione c'è anche vuota: una regione che nasce già piena non viene letta.
function SetsDoneContent({ exercise, sets, weightUnit, techniqueOn, correction, onClose, announcement }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const { editing, saving, error, message, open, close, save, rowRef } = correction;
  return (
    <>
      <DialogTitle id="sets-done-title" sx={{ color: colors.text }}>{t('focus.done_sets.title')}</DialogTitle>
      <DialogContent>
        {sets.length === 0 ? (
          <Typography sx={{ color: colors.textSecondary }}>{t('focus.done_sets.empty')}</Typography>
        ) : (
          <>
            <Typography variant="body2" sx={{ color: colors.textSecondary, mb: 1 }}>{t('focus.done_sets.help')}</Typography>
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {sets.map((set) => (
                <Box component="li" key={set.setNumber} sx={{ borderTop: `1px solid ${colors.border}` }}>
                  {editing === set.setNumber ? (
                    <SetCorrectionForm appearance={focusSetCorrectionAppearance(colors)} weightUnit={weightUnit} set={set}
                      groupName={t('focus.edit_set.group', { name: slotLabel(t, setSlot(exercise, set.setNumber - 1), 'name') })}
                      showTechnique={!setSlot(exercise, set.setNumber - 1).isWarmup && techniqueOn}
                      plannedSet={plannedSetAt(exercise, set.setNumber - 1)}
                      saving={saving} error={error}
                      onSave={(changes) => save(set.setNumber, changes)} onCancel={() => close(set.setNumber)} />
                  ) : (
                    <ButtonBase onClick={() => open(set.setNumber)} ref={rowRef(set.setNumber)} sx={{
                      width: '100%', minHeight: 44, py: 1, px: 0.5, borderRadius: radius.sm, justifyContent: 'space-between', alignItems: 'center', textAlign: 'left', gap: 2, flexWrap: 'wrap',
                    }}>
                      {/* setNumber è la posizione (da 1) della serie: si mostra il numero dentro il suo tipo */}
                      <Typography variant="body2" sx={{ color: colors.textSecondary }}>{slotLabel(t, setSlot(exercise, set.setNumber - 1), 'name')}</Typography>
                      <Box sx={{ textAlign: 'right', ml: 'auto' }}>
                        <Typography variant="body2" sx={{ color: colors.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatSetText(set.weight, set.reps, weightUnit)}</Typography>
                        {set.intensity_technique && (
                          <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block' }}>{techniqueLabel(set.intensity_technique)}</Typography>
                        )}
                      </Box>
                    </ButtonBase>
                  )}
                </Box>
              ))}
            </Box>
          </>
        )}
        {/* Sempre nel DOM, ma vuota non occupa spazio */}
        <Typography role="status" variant="body2" sx={{ color: colors.text, mt: message ? 1 : 0 }}>{message}</Typography>
        {announcement !== undefined && <Box role="status" sx={visuallyHidden}>{announcement}</Box>}
      </DialogContent>
      <DialogActions>
        {/* Occupato ma non spento, come «Salva» nel modulo: il fuoco resta sul bottone */}
        <Button onClick={saving ? undefined : onClose} aria-disabled={saving || undefined}
          sx={{ color: colors.text, minHeight: 44, '&[aria-disabled="true"]': { opacity: 0.5 } }}>{t('common.close')}</Button>
      </DialogActions>
    </>
  );
}

// Possiede la finestra e lo stato della correzione, così «Chiudi», Esc e lo sfondo leggono lo stesso `saving`: mentre una
// correzione aspetta il server la finestra non si chiude (il modulo e l'errore che può arrivare devono restare).
function SetsDoneDialogSession({ open, onClose, onEditSet, startEditing, ...content }) {
  const { colors } = useFocusColors();
  const correction = useSetCorrection({
    onSave: (setNumber, changes) => onEditSet(content.exercise.id, setNumber, changes),
    startEditing,
  });
  return (
    <Dialog open={open} onClose={correction.saving ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="sets-done-title"
      PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl, ...DIALOG_TEXT_SX } }}>
      <SetsDoneContent {...content} correction={correction} onClose={onClose} />
    </Dialog>
  );
}

// A ogni apertura riga in modifica, messaggio ed errore ripartono da capo: a ogni apertura una chiave nuova, decisa nel render
// quando `open` passa da falso a vero (la finestra chiusa tiene lo stato fino alla riapertura, ma non si vede)
export default function SetsDoneDialog({ open, ...props }) {
  const [opening, setOpening] = useState({ open, count: 0 });
  if (opening.open !== open) setOpening({ open, count: opening.count + (open ? 1 : 0) });
  return <SetsDoneDialogSession key={opening.count} open={open} {...props} />;
}
