import { useEffect, useRef, useState } from 'react';
import { Box, ButtonBase, Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useFocusColors } from './useFocusColors';
import { slotLabel } from './slotLabel';
import SetCorrectionForm from '../../components/SetCorrectionForm';
import { plannedSetAt, setSlot } from '../../utils/focusSession';
import { formatSetText } from '../../i18n/format';
import { techniqueLabel } from '../../i18n/labels';
import { radius } from '../../theme/radius';

// Le serie fatte dell'esercizio (le saltate non ci sono), nell'ordine in cui sono state fatte; una alla volta si apre
// in modifica. L'esito si legge qui dentro: la pagina dietro la finestra è nascosta ai lettori di schermo.
// È separato dalla finestra perché si smonta con lei: a ogni apertura riga in modifica e messaggio ripartono da capo.
function SetsDoneContent({ exercise, sets, weightUnit, techniqueOn, onEditSet, startEditing, onClose }) {
  const { t } = useTranslation();
  const { colors } = useFocusColors();
  const [editing, setEditing] = useState(startEditing ?? null);
  const [message, setMessage] = useState('');
  const rowRefs = useRef({});
  // Chiusa la modifica (Salva o Annulla) il fuoco torna alla riga di quella serie
  const returnTo = useRef(null);
  useEffect(() => {
    if (editing === null && returnTo.current !== null) {
      rowRefs.current[returnTo.current]?.focus();
      returnTo.current = null;
    }
  }, [editing]);

  const open = (setNumber) => {
    // La regione riparte vuota a ogni modifica: lo stesso esito di prima verrebbe riletto
    setMessage('');
    setEditing(setNumber);
  };
  const close = (setNumber) => {
    returnTo.current = setNumber;
    setEditing(null);
  };
  const save = (set, changes) => {
    onEditSet(exercise.id, set.setNumber, changes);
    setMessage(t('focus.edit_set.done'));
    close(set.setNumber);
  };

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
                    <SetCorrectionForm look="focus" weightUnit={weightUnit} set={set}
                      groupName={t('focus.edit_set.group', { name: slotLabel(t, setSlot(exercise, set.setNumber - 1), 'name') })}
                      showTechnique={!setSlot(exercise, set.setNumber - 1).isWarmup && techniqueOn}
                      plannedSet={plannedSetAt(exercise, set.setNumber - 1)}
                      onSave={(changes) => save(set, changes)} onCancel={() => close(set.setNumber)} />
                  ) : (
                    <ButtonBase onClick={() => open(set.setNumber)} ref={(el) => { rowRefs.current[set.setNumber] = el; }} sx={{
                      width: '100%', minHeight: 44, py: 1, px: 0.5, borderRadius: radius.sm, justifyContent: 'space-between', alignItems: 'center', textAlign: 'left', gap: 2,
                    }}>
                      {/* setNumber è la posizione (da 1) della serie: si mostra il numero dentro il suo tipo */}
                      <Typography variant="body2" sx={{ color: colors.textSecondary }}>{slotLabel(t, setSlot(exercise, set.setNumber - 1), 'name')}</Typography>
                      <Box sx={{ textAlign: 'right' }}>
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
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ color: colors.text, minHeight: 44 }}>{t('common.close')}</Button>
      </DialogActions>
    </>
  );
}

export default function SetsDoneDialog({ open, onClose, ...content }) {
  const { colors } = useFocusColors();
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="sets-done-title"
      PaperProps={{ sx: { bgcolor: colors.bgCard, color: colors.text, borderRadius: radius.xxl } }}>
      <SetsDoneContent {...content} onClose={onClose} />
    </Dialog>
  );
}
