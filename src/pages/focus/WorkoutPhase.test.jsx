// Esercizio di Focus: chip "Ultima volta" (una serie senza peso, "8 rip" / "8 reps", segue la lingua) e barra in alto (contatore al centro)
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import WorkoutPhase from './WorkoutPhase';
import { barMetrics, BAR_METRICS } from '../../test/focusBar';

const noop = () => {};
const props = {
  currentExercise: { exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', min: 8, max: 8 }] },
  currentExerciseIndex: 0, totalExercises: 1, currentSetIndex: 0, totalSlotsForCurrentExercise: 1,
  currentSlot: { isWarmup: false, workingIndex: 0, workingCount: 1 },
  currentExerciseSets: [], canSwap: false, currentSkippedSets: [],
  lastSession: { sets: [{ weight: 0, reps: 8 }] },
  weightInput: '', repsInput: '', intensityTechniqueInput: '',
  onWeightChange: noop, onRepsChange: noop, onIntensityChange: noop, onConfirmSet: noop, onSkipSet: noop,
  onSkipWarmup: noop, onSkipExercise: noop, onOpenPicker: noop, onQuit: noop, onCloseQuitDialog: noop,
  onConfirmQuit: noop, onCloseRepsConfirm: noop, onConfirmReps: noop,
  quitDialogOpen: false, repsConfirmOpen: false, totalCompletedSets: 0, canEditSession: false,
};
const renderPhase = () => render(<ThemeModeProvider><WorkoutPhase {...props} /></ThemeModeProvider>);

describe('chip "Ultima volta" senza peso', () => {
  it('in italiano dice "8 rip"', () => {
    renderPhase();
    screen.getByText('8 rip');
  });

  it('in inglese dice "8 reps"', async () => {
    await i18n.changeLanguage('en');
    renderPhase();
    screen.getByText('8 reps');
  });

  it('in inglese una sola ripetizione è singolare: "1 rep"', async () => {
    await i18n.changeLanguage('en');
    render(<ThemeModeProvider><WorkoutPhase {...props} lastSession={{ sets: [{ weight: 0, reps: 1 }] }} /></ThemeModeProvider>);
    screen.getByText('1 rep');
  });
});

describe('barra in alto', () => {
  it('padding e tasti della barra: px 8, py 8, tasti 44x44 (stessa barra di scelta del giorno e riepilogo)', async () => {
    await i18n.changeLanguage('it');
    renderPhase();
    const quit = screen.getByRole('button', { name: 'Esci dall\'allenamento' });
    expect(barMetrics(quit)).toEqual(BAR_METRICS);
  });

  // jsdom non fa il layout: non si può misurare il centro dello schermo, si controlla la struttura che lo produce
  it('X, testo centrale, menu stanno in una griglia 44px minmax(0, 1fr) 44px: i tasti laterali hanno la stessa larghezza, il centro è esatto e non supera lo spazio fra i tasti', async () => {
    await i18n.changeLanguage('it');
    renderPhase();
    const quit = screen.getByRole('button', { name: 'Esci dall\'allenamento' });
    const bar = quit.parentElement;
    expect(getComputedStyle(bar).display).toBe('grid');
    expect(getComputedStyle(bar).gridTemplateColumns).toBe('44px minmax(0, 1fr) 44px');
    const [left, center, right] = Array.from(bar.children);
    expect(left).toBe(quit);
    expect(getComputedStyle(quit).width).toBe('44px');
    expect(center.textContent).toBe('Esercizio 1 di 1 · 00:00');
    expect(right.getAttribute('aria-label')).toBe('Altre azioni');
    expect(getComputedStyle(right).width).toBe('44px');
  });

  it('contatore e orologio stanno nello stesso elemento centrale, centrato, con cifre a larghezza fissa', async () => {
    await i18n.changeLanguage('it');
    renderPhase();
    const center = screen.getByText('Esercizio 1 di 1', { exact: false }).closest('span.MuiTypography-root');
    const style = getComputedStyle(center);
    expect(style.textAlign).toBe('center');
    expect(style.fontVariantNumeric).toBe('tabular-nums');
    // Può andare a capo (testo al 200%): niente nowrap sull'insieme, solo sulle due parti
    expect(style.whiteSpace).not.toBe('nowrap');
    // L'orologio non è una regione live: il lettore di schermo non lo rilegge a ogni secondo
    expect(center.querySelector('[aria-live], [role="timer"], [role="status"]')).toBeNull();
    expect(center.getAttribute('aria-live')).toBeNull();
  });

  it('contatore e tempo sono due parti che non si spezzano, con il separatore fra loro: a capo solo al «·»', async () => {
    await i18n.changeLanguage('it');
    renderPhase();
    const counter = screen.getByText('Esercizio 1 di 1');
    const center = counter.parentElement;
    const [first, separator, second] = Array.from(center.childNodes);
    expect(first).toBe(counter);
    expect(getComputedStyle(first).whiteSpace).toBe('nowrap');
    expect(separator.textContent).toBe(' · ');
    expect(second.textContent).toBe('00:00');
    expect(getComputedStyle(second).whiteSpace).toBe('nowrap');
    expect(center.childNodes).toHaveLength(3);
    // Né ellissi né testo rimpicciolito: ingrandendo non si perde contenuto
    const centerStyle = getComputedStyle(center);
    expect(centerStyle.textOverflow).not.toBe('ellipsis');
    expect(centerStyle.overflow).not.toBe('hidden');
  });

  it('non c\'è l\'icona dell\'orologio', async () => {
    await i18n.changeLanguage('it');
    const { container } = renderPhase();
    expect(container.querySelector('[data-testid="AccessTimeIcon"]')).toBeNull();
  });
});
