// Finestre delle schede con il testo al 200% (WCAG 1.4.4): il testo si spezza, i pulsanti vanno a capo con la finestra stretta
// (a 100% la riga non cambia). jsdom non fa il layout: si controlla il CSS scritto; la prova vera è la misura in browser
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { dialogReflows } from '../../test/dialogWrap';
import NewPlanDialog from './NewPlanDialog';
import EditPlanDialog from './EditPlanDialog';
import RenameDayDialog from './RenameDayDialog';
import DeletePlanDialog from './DeletePlanDialog';
import DeleteDayDialog from './DeleteDayDialog';
import AddDayGoalDialog from './AddDayGoalDialog';
import DeleteExerciseDialog from './DeleteExerciseDialog';
import ActivatePlanGoalDialog from './ActivatePlanGoalDialog';
import EditExerciseDialog from './EditExerciseDialog';
import ConfirmDialog from '../../components/ConfirmDialog';

const noop = () => {};
const plan = { id: 1, name: 'Forza', description: 'Cinque per cinque', is_active: 1 };
const exercise = { id: 5, exercise_name: 'Panca', name: 'Panca', muscle_group: 'petto', rest: 90, notes: '', planned_sets: null };

describe('finestre delle schede: testo al 200%', () => {
  it.each([
    ['nuova scheda', false, <NewPlanDialog open onClose={noop} onCreate={noop} dayLimit={7} isFree={false} />],
    ['modifica scheda', false, <EditPlanDialog open plan={plan} onClose={noop} onSave={noop} />],
    ['rinomina giorno', false, <RenameDayDialog open day={{ id: 2, name: 'Giorno A' }} onClose={noop} onSave={noop} />],
    ['modifica esercizio', false, <EditExerciseDialog open target={{ dayId: 1, exercise }} onClose={noop} onSave={noop} />],
    ['conferma generica', false, <ConfirmDialog open title="Titolo" text="Testo" cta="Elimina" onConfirm={noop} onClose={noop} />],
    ['obiettivo prima di aggiungere un giorno', true, <AddDayGoalDialog open choice={{ from: 3, to: 4 }} onClose={noop} onAdd={vi.fn()} />],
    ['elimina scheda', true, <DeletePlanDialog open plan={plan} onClose={noop} onDelete={vi.fn()} readGoalAfterDelete={async () => null} />],
    ['elimina giorno', true, <DeleteDayDialog day={{ id: 2, name: 'Giorno A' }} features={['focus_session_edit']} onClose={noop} onDelete={vi.fn()} />],
    ['attiva scheda con l\'obiettivo che cambia', true, <ActivatePlanGoalDialog open change={{ from: 3, to: 4, rises: true }} onClose={noop} onActivate={vi.fn()} />],
    ['elimina esercizio', true, <DeleteExerciseDialog open target={{ dayId: 1, exercise }} onClose={noop} onDelete={vi.fn()} />],
  ])('%s: il testo si spezza e i pulsanti vanno a capo', (_name, shrink, element) => {
    render(<ThemeModeProvider>{element}</ThemeModeProvider>);
    expect(dialogReflows({ shrink, grown: !shrink })).toBe(true);
  });
});

describe('campi delle schede: il segnaposto non si taglia', () => {
  it('«Nuova scheda»: il nome è un campo che manda a capo il segnaposto, la descrizione cresce con il suo', () => {
    render(<ThemeModeProvider><NewPlanDialog open onClose={noop} onCreate={noop} dayLimit={7} isFree={false} /></ThemeModeProvider>);
    expect(screen.getByPlaceholderText('Es. Forza 5x5').tagName).toBe('TEXTAREA');
    expect(screen.getByPlaceholderText('Breve descrizione dell\'obiettivo della scheda').hasAttribute('rows')).toBe(false);
  });

  it('«Modifica esercizio»: le note crescono con il segnaposto', () => {
    render(<ThemeModeProvider><EditExerciseDialog open target={{ dayId: 1, exercise }} onClose={noop} onSave={noop} /></ThemeModeProvider>);
    expect(screen.getByPlaceholderText('Inserisci eventuali note sull\'esercizio').hasAttribute('rows')).toBe(false);
  });
});
