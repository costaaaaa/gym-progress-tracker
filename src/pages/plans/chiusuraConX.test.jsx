// Le finestre delle schede con una scelta: la X «Chiudi» in testata vale «Annulla» (stesso gestore), è bloccata dove una richiesta in
// corso spegne «Annulla», e i pulsanti in fondo restano.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked } from '../../test/closeX';
import NewPlanDialog from './NewPlanDialog';
import EditPlanDialog from './EditPlanDialog';
import EditExerciseDialog from './EditExerciseDialog';
import DeletePlanDialog from './DeletePlanDialog';
import DeleteDayDialog from './DeleteDayDialog';
import DeleteExerciseDialog from './DeleteExerciseDialog';

const noop = () => {};
const plan = { id: 1, name: 'Forza', description: 'Cinque per cinque', is_active: 0 };
const exercise = { id: 5, exercise_name: 'Panca', name: 'Panca', muscle_group: 'petto', rest: 90, notes: '', planned_sets: null };
const target = { dayId: 1, exercise };
const day = { id: 2, name: 'Giorno A' };
const show = (element) => render(<ThemeModeProvider>{element}</ThemeModeProvider>);
const dialogEl = () => screen.getByRole('dialog');
// Una richiesta che non risponde mai: la finestra resta «in corso»
const never = () => new Promise(() => {});

// nome, finestra con `onClose`, pulsanti in fondo
const CASES = [
  ['nuova scheda', (onClose) => <NewPlanDialog open onClose={onClose} onCreate={noop} dayLimit={7} isFree={false} />, ['Annulla', 'Crea']],
  ['modifica scheda', (onClose) => <EditPlanDialog open plan={plan} onClose={onClose} onSave={noop} />, ['Annulla', 'Salva']],
  ['modifica esercizio', (onClose) => <EditExerciseDialog open target={target} onClose={onClose} onSave={noop} />, ['Annulla', 'Salva modifiche']],
  ['elimina scheda', (onClose) => <DeletePlanDialog open plan={plan} onClose={onClose} onDelete={vi.fn()} readGoalAfterDelete={async () => null} />, ['Annulla', 'Elimina']],
  ['elimina giorno', (onClose) => <DeleteDayDialog day={day} features={['focus_session_edit']} onClose={onClose} onDelete={vi.fn()} />, ['Annulla', 'Elimina']],
  ['elimina esercizio', (onClose) => <DeleteExerciseDialog open target={target} onClose={onClose} onDelete={vi.fn()} />, ['Annulla', 'Elimina']],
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

describe('con una richiesta in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', () => {
  const cancelIsOff = () => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true);

  it('modifica scheda', async () => {
    const onClose = vi.fn();
    show(<EditPlanDialog open plan={plan} onClose={onClose} onSave={never} />);
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(cancelIsOff);
    expectXBlocked(dialogEl(), onClose);
  });

  it('elimina scheda', async () => {
    const onClose = vi.fn();
    show(<DeletePlanDialog open plan={plan} onClose={onClose} onDelete={never} readGoalAfterDelete={async () => null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Elimina' }));
    await waitFor(cancelIsOff);
    expectXBlocked(dialogEl(), onClose);
  });

  it('elimina giorno', async () => {
    const onClose = vi.fn();
    show(<DeleteDayDialog day={day} features={['focus_session_edit']} onClose={onClose} onDelete={never} />);
    fireEvent.click(screen.getByRole('button', { name: 'Elimina' }));
    await waitFor(cancelIsOff);
    expectXBlocked(dialogEl(), onClose);
  });

  it('elimina esercizio', async () => {
    const onClose = vi.fn();
    show(<DeleteExerciseDialog open target={target} onClose={onClose} onDelete={never} />);
    fireEvent.click(screen.getByRole('button', { name: 'Elimina' }));
    await waitFor(cancelIsOff);
    expectXBlocked(dialogEl(), onClose);
  });
});
