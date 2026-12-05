// Riepilogo di Focus: barra in alto e, con il testo al 200%, un layout che va a capo invece di uscire dallo schermo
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

// jsdom non fa il layout: con il testo al 200% (WCAG 1.4.4) si controlla la struttura che permette di andare a capo,
// la prova vera è la misura in browser
describe('testo al 200%', () => {
  const renderSummary = async (extra = {}) => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><SummaryPhase {...props} {...extra} /></ThemeModeProvider>);
  };

  it('i tre numeri (esercizi, serie, durata) vanno a capo invece di uscire dallo schermo, restando centrati', async () => {
    await renderSummary();
    const row = screen.getByRole('group', { name: 'Esercizi' }).parentElement;
    expect(row.children).toHaveLength(3);
    const style = getComputedStyle(row);
    expect(style.display).toBe('flex');
    expect(style.flexWrap).toBe('wrap');
    expect(style.justifyContent).toBe('center');
  });

  it('«Allenamento completato!» e i nomi degli esercizi possono spezzarsi anche dentro una parola lunga', async () => {
    await renderSummary({
      selectedDay: { name: 'Push', exercises: [{ id: 1, exercise_id: 1, exercise_name: 'Distensioni', muscle_group: 'petto', planned_sets: [] }] },
      completedSets: { 1: [{ setNumber: 1, weight: 50, reps: 8 }] },
    });
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Allenamento completato!' })).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Distensioni' })).overflowWrap).toBe('anywhere');
  });
});
