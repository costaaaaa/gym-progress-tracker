import { Box, Button, ButtonBase, Card, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import { useTranslation } from 'react-i18next';
import { planSummary } from '../../utils/plannedSets';
import { TITLE_FONT_FAMILY } from '../../utils/fonts';
import { radius } from '../../theme/radius';
import MoveControls from './MoveControls';
import { ACTIONS_ROW, DANGER_TEXT, NEUTRAL_OUTLINED, flushTextButton, flushTextButtonInActionsRow } from '../../utils/buttonStyles';

// Comando a icona: area toccabile di 44 px
const CONTROL_SX = { width: 44, height: 44, minWidth: 44, minHeight: 44, color: 'text.secondary' };

// Il riquadro di un giorno: nome e tutti gli esercizi, nell'ordine. Non tiene stato né chiama il server: cosa è
// acceso (`editing`, `canStart`) e cosa fare sui comandi lo decide la pagina. In sola lettura (`readOnly`) i comandi
// degli esercizi e «Aggiungi esercizio» non ci sono; «Elimina giorno» c'è solo con più di un giorno (`canDelete`).
// Con «Modifica» acceso e la scheda modificabile il nome del giorno è un pulsante, con la matita accanto: sta dentro il titolo
// (resta un h2) e apre la rinomina (`onRenameDay(giorno, pulsante)`). Il nome va a capo senza uscire dal riquadro.
// Con gli stessi due requisiti, accanto al titolo ci sono le frecce su e giù del giorno (MoveControls). `move` le descrive:
// `{ index, count, onMove, movingDirection }` (il posto del giorno, quanti giorni ha la scheda, lo spostamento
// `onMove(giorno, direzione)` e la direzione della richiesta in corso su questo giorno, null se non ce n'è).
// Le frecce degli esercizi sono le stesse (MoveControls), nel gruppo dei comandi dell'esercizio. `exerciseMove` le descrive:
// `{ onMove, movingId, movingDirection }` (lo spostamento `onMove(giorno, esercizio, direzione)`, e l'id e la direzione
// dell'esercizio con una richiesta in corso, null se non ce n'è). Porta `movingId` perché la lista degli esercizi
// la scorre PlanDay, non PlanPage: PlanPage non può scegliere la direzione per ogni esercizio. `move` del giorno porta solo
// `movingDirection` perché PlanPage scorre i giorni e sa già quale è in movimento.
const PlanDay = ({
  day, editing, readOnly, canStart, canDelete,
  onStart, onRenameDay, move, exerciseMove, onAddExercise, onDeleteDay, onEditExercise, onDeleteExercise,
}) => {
  const { t } = useTranslation();
  const exercises = day.exercises || [];
  const canAddExercise = !readOnly;
  const canEditDay = editing && !readOnly;

  const heading = (
    <Typography component="h2" sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.25rem', ...(canEditDay && { minWidth: 0 }) }}>
      {canEditDay ? (
        // Margini negativi e rientro uguali: il testo resta dov'è nel titolo semplice, il fondo al tocco lo circonda
        <ButtonBase
          onClick={(event) => onRenameDay(day, event.currentTarget)}
          aria-label={t('plans.rename_day.aria', { name: day.name })}
          sx={{
            display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 44, minHeight: 44, maxWidth: 'calc(100% + 12px)',
            mx: -0.75, px: 0.75, borderRadius: radius.sm, textAlign: 'left',
            font: 'inherit', letterSpacing: 'inherit', color: 'inherit', '&:hover': { bgcolor: 'action.hover' },
          }}
        >
          <Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{day.name}</Box>
          <EditIcon fontSize="small" sx={{ flexShrink: 0, color: 'text.secondary' }} />
        </ButtonBase>
      ) : day.name}
    </Typography>
  );

  return (
    <Card sx={{ height: '100%', p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {canEditDay ? (
        // Il nome può andare a capo; le frecce restano di 44 px l'una e non escono dal riquadro
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
          {heading}
          <MoveControls
            index={move.index}
            count={move.count}
            upLabel={t('plans.move_day_up.aria', { name: day.name })}
            downLabel={t('plans.move_day_down.aria', { name: day.name })}
            onMove={(direction) => move.onMove(day, direction)}
            movingDirection={move.movingDirection}
            sx={{ mr: -1.5 }} // il margine negativo porta l'icona al bordo del riquadro, come il gruppo di comandi degli esercizi
          />
        </Box>
      ) : heading}

      {exercises.length > 0 ? (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column' }}>
          {exercises.map((exercise, index) => (
            <Box
              component="li"
              key={exercise.id}
              sx={{
                display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1, py: 1,
                borderTop: index > 0 ? '1px solid' : 'none', borderColor: 'divider',
              }}
            >
              <Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
                <Typography sx={{ fontSize: '1rem', fontWeight: 600, overflowWrap: 'anywhere' }}>{exercise.exercise_name}</Typography>
                <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>
                  {t('plans.plan_line', { summary: planSummary(exercise.planned_sets), rest: exercise.rest })}
                </Typography>
                {exercise.notes && (
                  <Typography sx={{ fontSize: '1rem', color: 'text.secondary', mt: 0.5, fontStyle: 'italic' }}>
                    {t('plans.notes', { notes: exercise.notes })}
                  </Typography>
                )}
              </Box>
              {/* Margine negativo sul gruppo, pari al rientro delle icone (44 px di area, 20 di icona): ciò che si vede parte dal bordo del testo */}
              {editing && !readOnly && (
                <Box sx={{ display: 'flex', flexShrink: 0, mx: -1.5 }}>
                  <MoveControls
                    index={index}
                    count={exercises.length}
                    upLabel={t('plans.move_up.aria', { name: exercise.exercise_name })}
                    downLabel={t('plans.move_down.aria', { name: exercise.exercise_name })}
                    onMove={(direction) => exerciseMove.onMove(day, exercise, direction)}
                    movingDirection={exerciseMove.movingId === exercise.id ? exerciseMove.movingDirection : null}
                  />
                  <IconButton
                    aria-label={t('plans.edit_exercise.aria', { name: exercise.exercise_name })}
                    onClick={() => onEditExercise({ dayId: day.id, exercise })}
                    sx={CONTROL_SX}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label={t('plans.delete_exercise.aria', { name: exercise.exercise_name })}
                    onClick={() => onDeleteExercise({ dayId: day.id, exercise })}
                    sx={CONTROL_SX}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              )}
            </Box>
          ))}
        </Box>
      ) : (
        <Typography sx={{ fontSize: '1rem', color: 'text.secondary' }}>{t('plans.no_exercises')}</Typography>
      )}

      {!editing && canStart && (
        <Button
          variant="contained"
          onClick={() => onStart(day)}
          aria-label={t('plans.start_day_aria', { day: day.name })}
          sx={{ alignSelf: 'flex-start', minHeight: 44, fontSize: '1rem', fontWeight: 600 }}
        >
          {t('plans.start_day')}
        </Button>
      )}

      {editing && (canAddExercise || canDelete) && (
        <Box sx={{ ...ACTIONS_ROW, mt: 'auto' }}>
          {canAddExercise && (
            <Button variant="outlined" color="inherit" startIcon={<AddIcon />} onClick={onAddExercise} sx={{ ...NEUTRAL_OUTLINED, minHeight: 44 }}>
              {t('plans.add_exercise')}
            </Button>
          )}
          {/* Il margine negativo porta l'etichetta al bordo del testo della card: senza «Aggiungi esercizio» è l'unico bottone della riga */}
          {canDelete && (
            <Button
              onClick={() => onDeleteDay(day)}
              aria-label={t('plans.delete_day.aria', { name: day.name })}
              sx={(theme) => ({ ...DANGER_TEXT, ...(canAddExercise ? flushTextButtonInActionsRow(theme) : flushTextButton('left')) })}
            >
              {t('plans.delete_day_action')}
            </Button>
          )}
        </Box>
      )}
    </Card>
  );
};

export default PlanDay;
