// Riepilogo di Focus: barra in alto e, con il testo al 200%, un layout che va a capo invece di uscire dallo schermo
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SummaryPhase from './SummaryPhase';
import { isInlineContainer, containerRulesOf } from '../../test/containerCss';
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

  // jsdom non misura: scrollHeight = 20 px per riga di testo (il segnaposto conta come testo quando il campo è vuoto)
  describe('altezza delle note (minRows: almeno tre righe e cresce con il testo)', () => {
    let scrollHeight;
    beforeEach(() => {
      scrollHeight = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function () {
        return 20 * Math.max(1, String(this.value).split('\n').length);
      });
    });
    afterEach(() => scrollHeight.mockRestore());

    it.each([
      ['vuote: tre righe, il segnaposto non si taglia', '', '60px'],
      ['cinque righe scritte: cinque righe di altezza', 'a\nb\nc\nd\ne', '100px'],
    ])('note %s', async (_nome, workoutNotes, height) => {
      await renderSummary({ workoutNotes });
      const notes = screen.getByLabelText(/Note sull'allenamento/);
      expect(notes.tagName).toBe('TEXTAREA');
      await waitFor(() => expect(notes.style.height).toBe(height));
    });
  });

  it('«Allenamento completato!» e i nomi degli esercizi possono spezzarsi anche dentro una parola lunga', async () => {
    await renderSummary({
      selectedDay: { name: 'Push', exercises: [{ id: 1, exercise_id: 1, exercise_name: 'Distensioni', muscle_group: 'petto', planned_sets: [] }] },
      completedSets: { 1: [{ setNumber: 1, weight: 50, reps: 8 }] },
    });
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Allenamento completato!' })).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Distensioni' })).overflowWrap).toBe('anywhere');
    for (const name of ['Allenamento completato!', 'Distensioni']) {
      const title = screen.getByRole('heading', { name });
      expect(isInlineContainer(title.parentElement)).toBe(false);
    }
  });

  it('la finestra Condividi spezza le parole lunghe e i suoi bottoni vanno a capo', async () => {
    const shareStats = buildShareStats({
      exercises: [{ name: 'Panca piana', muscle_group: 'petto', sets: [{ weight: 80, reps: 5 }] }],
      date: '2026-10-18 10:00:00', durationSec: 3600, title: 'Petto', records: [],
    });
    await renderSummary({ shareStats, savedResult: { success: true } });
    const dialog = await screen.findByRole('dialog', { name: 'Condividi' });
    expect(getComputedStyle(dialog).overflowWrap).toBe('anywhere');
    // La riga dei pulsanti va a capo sempre (la base di «Condividi» è il suo testo); nella query stretta (19rem) anche le parole si spezzano
    const actions = screen.getByRole('button', { name: 'Scarica' }).parentElement;
    expect(getComputedStyle(actions).flexWrap).toBe('wrap');
    expect(containerRulesOf(actions)).toEqual([{ query: '(max-width: 19rem)', body: expect.stringContaining('overflow-wrap:anywhere') }]);
    // Dialogo fullWidth: il contenitore è la finestra (Paper), non la radice a tutto schermo
    expect(isInlineContainer(dialog)).toBe(true);
    expect(isInlineContainer(dialog.closest('.MuiDialog-root'))).toBe(false);
  });
});
