// Finestre dello Storico e delle misure con il testo al 200% (WCAG 1.4.4): il testo si spezza, i pulsanti vanno a capo con la
// finestra stretta (a 100% la riga non cambia). jsdom non fa il layout: si controlla il CSS scritto
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { dialogReflows } from '../../test/dialogWrap';
import DeleteWorkoutDialog from './DeleteWorkoutDialog';
import EditWorkoutDateDialog from '../../components/EditWorkoutDateDialog';
import RecordWorkoutDialog from '../../components/RecordWorkoutDialog';
import NewMeasurementDialog from '../body/NewMeasurementDialog';
import SetCorrectionForm from '../../components/SetCorrectionForm';

vi.mock('../../utils/analytics', () => ({ track: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ weightUnit: 'kg' }) }));

const noop = () => {};

describe('finestre dello Storico: testo al 200%', () => {
  it.each([
    ['elimina allenamento', true, <DeleteWorkoutDialog workout={{ id: 1 }} onClose={noop} onConfirm={noop} previewDelete={vi.fn(() => Promise.resolve(null))} showLevels={false} weightUnit="kg" />],
    ['modifica data', false, <EditWorkoutDateDialog open onClose={noop} workout={{ id: 7, date: '2026-10-18 02:00:00' }} onUpdateSuccess={noop} weightUnit="kg" />],
    ['registra allenamento', false, <RecordWorkoutDialog open onClose={noop} activePlan={null} />],
    ['nuova misura', false, <NewMeasurementDialog open onClose={noop} save={noop} onNotify={noop} weightUnit="kg" />],
  ])('%s: il testo si spezza e i pulsanti vanno a capo', (_name, shrink, element) => {
    render(<ThemeModeProvider>{element}</ThemeModeProvider>);
    expect(dialogReflows({ shrink, grown: !shrink })).toBe(true);
  });
});

describe('correzione di una serie: testo al 200%', () => {
  it('«Annulla» e «Salva» vanno a capo uno sotto l\'altro invece di spezzare la parola (il modulo è anche quello del Focus)', () => {
    render(<ThemeModeProvider><SetCorrectionForm groupName="Serie 1" set={{ weight: '72.5', reps: 8 }} weightUnit="kg" onSave={noop} onCancel={noop} /></ThemeModeProvider>);
    expect(getComputedStyle(screen.getByRole('button', { name: 'Annulla' }).parentElement).flexWrap).toBe('wrap');
  });
});
