// Le finestre delle schede con una scelta: la X «Chiudi» in testata vale «Annulla» (stesso gestore), è bloccata dove una richiesta in
// corso spegne «Annulla», e i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked, DISMISS_GESTURES } from '../../test/closeX';
import NewPlanDialog from './NewPlanDialog';
import EditPlanDialog from './EditPlanDialog';
import RenameDayDialog from './RenameDayDialog';
import EditExerciseDialog from './EditExerciseDialog';
import DeletePlanDialog from './DeletePlanDialog';
import DeleteDayDialog from './DeleteDayDialog';
import DeleteExerciseDialog from './DeleteExerciseDialog';
import ActivatePlanGoalDialog from './ActivatePlanGoalDialog';

const noop = () => {};
const plan = { id: 1, name: 'Forza', description: 'Cinque per cinque', is_active: 0 };
const exercise = { id: 5, exercise_name: 'Panca', name: 'Panca', muscle_group: 'petto', rest: 90, notes: '', planned_sets: null };
const target = { dayId: 1, exercise };
const day = { id: 2, name: 'Giorno A' };
const show = (element) => render(<ThemeModeProvider>{element}</ThemeModeProvider>);
const dialogEl = () => screen.getByRole('dialog');

// nome, finestra con `onClose`, pulsanti in fondo
const CASES = [
  ['nuova scheda', (onClose) => <NewPlanDialog open onClose={onClose} onCreate={noop} dayLimit={7} isFree={false} />, ['Annulla', 'Crea']],
  ['modifica scheda', (onClose) => <EditPlanDialog open plan={plan} onClose={onClose} onSave={noop} />, ['Annulla', 'Salva']],
  ['rinomina giorno', (onClose) => <RenameDayDialog open day={day} onClose={onClose} onSave={noop} />, ['Annulla', 'Salva']],
  ['modifica esercizio', (onClose) => <EditExerciseDialog open target={target} onClose={onClose} onSave={noop} />, ['Annulla', 'Salva modifiche']],
  ['elimina scheda', (onClose) => <DeletePlanDialog open plan={plan} onClose={onClose} onDelete={vi.fn()} readGoalAfterDelete={async () => null} />, ['Annulla', 'Elimina']],
  ['elimina giorno', (onClose) => <DeleteDayDialog day={day} features={['focus_session_edit']} onClose={onClose} onDelete={vi.fn()} />, ['Annulla', 'Elimina']],
  ['elimina esercizio', (onClose) => <DeleteExerciseDialog open target={target} onClose={onClose} onDelete={vi.fn()} />, ['Annulla', 'Elimina']],
  ['attiva scheda', (onClose) => <ActivatePlanGoalDialog open change={{ from: 3, to: 4, rises: true }} onClose={onClose} onActivate={vi.fn()} />, ['Annulla', 'Attiva']],
];

describe.each(CASES)('%s', (_name, finestra, footer) => {
  it('la X «Chiudi» è in testata e i pulsanti in fondo restano', () => {
    show(finestra(noop));
    expectXInHeader(dialogEl(), footer);
  });

  it('la X chiude come «Annulla»', () => {
    const onClose = vi.fn();
    show(finestra(onClose));
    expectXActsLikeCancel(dialogEl(), 'Annulla', onClose);
  });
});

// nome, finestra con `onClose` e la richiesta che non risponde (`request`), nome del pulsante che la avvia e, se serve, `prepare`: i
// passi che rendono l'invio possibile («Nuova scheda» e «Rinomina giorno» vogliono prima un nome scritto o cambiato). `end()` fa
// rispondere la richiesta (con `false`: «Crea» e «Salva» non chiudono da sé; le eliminazioni chiamano `onClose` da sole, e il test
// azzera il mock prima di provare Esc).
const BLOCKED = [
  ['nuova scheda', (onClose, request) => <NewPlanDialog open onClose={onClose} onCreate={request} dayLimit={7} isFree={false} />, 'Crea',
    () => fireEvent.change(screen.getByLabelText('Nome scheda'), { target: { value: 'Nuova' } })],
  ['modifica scheda', (onClose, request) => <EditPlanDialog open plan={plan} onClose={onClose} onSave={request} />, 'Salva'],
  ['rinomina giorno', (onClose, request) => <RenameDayDialog open day={day} onClose={onClose} onSave={request} />, 'Salva',
    () => fireEvent.change(screen.getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } })],
  ['elimina scheda', (onClose, request) => <DeletePlanDialog open plan={plan} onClose={onClose} onDelete={request} readGoalAfterDelete={async () => null} />, 'Elimina'],
  ['elimina giorno', (onClose, request) => <DeleteDayDialog day={day} features={['focus_session_edit']} onClose={onClose} onDelete={request} />, 'Elimina'],
  ['elimina esercizio', (onClose, request) => <DeleteExerciseDialog open target={target} onClose={onClose} onDelete={request} />, 'Elimina'],
  ['attiva scheda', (onClose, request) => <ActivatePlanGoalDialog open change={{ from: 3, to: 4, rises: true }} onClose={onClose} onActivate={request} />, 'Attiva'],
];

// Prepara l'invio (`prepare`), avvia la richiesta e aspetta che «Annulla» si spenga; `end()` la fa rispondere
const startRequest = async (finestra, startName, prepare) => {
  const onClose = vi.fn();
  let end;
  const request = () => new Promise((resolve) => { end = () => resolve(false); });
  show(finestra(onClose, request));
  prepare?.();
  fireEvent.click(screen.getByRole('button', { name: startName }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
  return { onClose, end: () => act(async () => { end(); }) };
};

describe.each(BLOCKED)('%s, con una richiesta in corso', (_name, finestra, startName, prepare) => {
  it('la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    const { onClose } = await startRequest(finestra, startName, prepare);
    expectXBlocked(dialogEl(), onClose);
  });

  it.each(DISMISS_GESTURES)('%s non chiude; a richiesta finita chiude di nuovo', async (_route, dismiss) => {
    const { onClose, end } = await startRequest(finestra, startName, prepare);
    dismiss(dialogEl());
    expect(onClose).not.toHaveBeenCalled();
    await end();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false));
    onClose.mockClear();
    dismiss(dialogEl());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
