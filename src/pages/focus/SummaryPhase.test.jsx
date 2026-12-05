// Riepilogo di Focus: barra in alto
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SummaryPhase from './SummaryPhase';
import { focusBarMetrics, FOCUS_BAR_EXPECTED } from '../../test/focusBar';

const noop = () => {};
const props = {
  weightUnit: 'kg', activePlan: { name: 'Scheda' }, selectedDay: { name: 'Push', exercises: [] },
  completedSets: {}, historyIndex: {}, shareDate: null, elapsedSeconds: 0, elapsedTime: '00:00', totalCompletedSets: 0,
  workoutNotes: '', onNotesChange: noop, saving: false, savedResult: null, onSave: noop, onQuit: noop, onGoHome: noop,
  levelsOn: false, techniqueOn: false, onEditSet: noop, shareStats: null, onOpenShare: noop, onCloseShare: noop,
  quitDialogOpen: false, onCloseQuitDialog: noop, onConfirmQuit: noop,
};

describe('barra in alto', () => {
  it('stesse misure della barra dell\'allenamento: px 8, py 8, freccia 44x44', async () => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><SummaryPhase {...props} /></ThemeModeProvider>);
    expect(focusBarMetrics(screen.getByRole('button', { name: 'Esci dall\'allenamento' }))).toEqual(FOCUS_BAR_EXPECTED);
  });
});
