// Riepilogo di Focus: barra in alto e, con il testo al 200%, un layout che va a capo invece di uscire dallo schermo
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SummaryPhase from './SummaryPhase';
import { wrapsOnlyInNarrowContainer, isInlineContainer } from '../../test/dialogWrap';
import { focusBarMetrics, FOCUS_BAR_EXPECTED } from '../../test/focusBar';
import { buildShareStats } from '../../utils/shareCard';

// Il disegno della card non gira in jsdom (vedi ShareCardDialog.test)
vi.mock('../../utils/analytics', () => ({ track: vi.fn() }));
vi.mock('../../utils/renderShareCard', () => ({
  loadCardFonts: () => Promise.resolve(),
  renderCardToCanvas: vi.fn(),
  canvasToPngFile: () => Promise.resolve(null),
  loadPhoto: vi.fn(() => Promise.resolve(null)),
}));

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

  it('la finestra Condividi spezza le parole lunghe e i suoi bottoni vanno a capo', async () => {
    const shareStats = buildShareStats({
      exercises: [{ name: 'Panca piana', muscle_group: 'petto', sets: [{ weight: 80, reps: 5 }] }],
      date: '2026-10-18 10:00:00', durationSec: 3600, title: 'Petto', records: [],
    });
    await renderSummary({ shareStats, savedResult: { success: true } });
    const dialog = await screen.findByRole('dialog', { name: 'Condividi' });
    expect(getComputedStyle(dialog).overflowWrap).toBe('anywhere');
    expect(wrapsOnlyInNarrowContainer(screen.getByRole('button', { name: 'Scarica' }).parentElement)).toBe(true);
    expect(isInlineContainer(dialog.closest('.MuiDialog-root'))).toBe(true);
  });
});
