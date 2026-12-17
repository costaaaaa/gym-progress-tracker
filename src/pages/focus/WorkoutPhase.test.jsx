// Esercizio di Focus: chip "Ultima volta" (una serie senza peso, "8 rip" / "8 reps", segue la lingua) e barra in alto (contatore al centro)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup, waitFor } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import WorkoutPhase from './WorkoutPhase';
import { focusBarMetrics, FOCUS_BAR_EXPECTED } from '../../test/focusBar';
import { isInlineContainer, containerRulesOf, inputRulesOf, ownRulesOf, pseudoRulesOf } from '../../test/containerCss';
import { closeX, expectXInHeader, expectXBlocked } from '../../test/closeX';

// L'account serve alla riga dei dischi e alla finestra «Dischi» (solo `plate_setup`); le altre prove di questo file non lo leggono
const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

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
    expect(focusBarMetrics(quit)).toEqual(FOCUS_BAR_EXPECTED);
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
    expect(center.textContent).toBe('Esercizio 1 di 1 ·\u00a000:00');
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

  it('contatore e tempo sono due parti che non si spezzano, con il separatore fra loro: si va a capo solo prima del «·», che resta con il tempo', async () => {
    await i18n.changeLanguage('it');
    renderPhase();
    const counter = screen.getByText('Esercizio 1 di 1');
    const center = counter.parentElement;
    const [first, separator, second] = Array.from(center.childNodes);
    expect(first).toBe(counter);
    expect(getComputedStyle(first).whiteSpace).toBe('nowrap');
    // Spazio normale prima del «·» (qui si va a capo), spazio non separabile dopo: il «·» resta attaccato al tempo
    expect(separator.textContent).toBe(' ·\u00a0');
    expect(second.textContent).toBe('00:00');
    expect(getComputedStyle(second).whiteSpace).toBe('nowrap');
    expect(center.childNodes).toHaveLength(3);
  });

  it('non c\'è l\'icona dell\'orologio', async () => {
    await i18n.changeLanguage('it');
    const { container } = renderPhase();
    expect(container.querySelector('[data-testid="AccessTimeIcon"]')).toBeNull();
  });
});

// jsdom non fa il layout: con il testo al 200% (WCAG 1.4.4) si controlla la struttura che permette di andare a capo,
// la prova vera è la misura in browser
describe('testo al 200%', () => {
  const renderPhase200 = async (extra = {}) => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><WorkoutPhase {...props} exerciseTransition techniqueOn {...extra} /></ThemeModeProvider>);
  };

  it('il nome dell\'esercizio si spezza anche dentro una parola lunga', async () => {
    await renderPhase200();
    const title = screen.getByRole('heading', { name: 'Trazioni' });
    expect(getComputedStyle(title).overflowWrap).toBe('anywhere');
    expect(isInlineContainer(title.parentElement)).toBe(false);
  });

  it('peso e ripetizioni vanno uno sotto l\'altro quando non stanno affiancati: riga che va a capo, elementi con base in rem', async () => {
    await renderPhase200();
    const weight = screen.getByLabelText('Peso (kg)').closest('.MuiTextField-root');
    // Il campo delle ripetizioni sta in una cella: l'elemento della riga è la cella
    const reps = screen.getByLabelText('Ripetizioni').closest('.MuiTextField-root').parentElement;
    const row = weight.parentElement;
    expect(reps.parentElement).toBe(row);
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    // La base è in rem: a 100% sono 120 px (due campi stanno affiancati a 320 px), con il testo al 200% sono 240 px e non stanno più
    // in due nella riga: vanno uno sotto l'altro
    for (const field of [weight, reps]) {
      expect(getComputedStyle(field).flexBasis).toBe('120px');
      expect(getComputedStyle(field).flexGrow).toBe('1');
    }
    document.documentElement.style.fontSize = '200%';
    try {
      for (const field of [weight, reps]) expect(getComputedStyle(field).flexBasis).toBe('240px');
    } finally {
      document.documentElement.style.fontSize = '';
    }
  });

  it('la riga della tecnica: quattro colonne a 100%; con il testo ingrandito, due e poi una (container query in rem)', async () => {
    await renderPhase200();
    const row = screen.getByRole('group', { name: 'Tecnica di intensità' });
    expect(getComputedStyle(row).display).toBe('grid');
    expect(getComputedStyle(row).gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    // jsdom non valuta le container query: si leggono le regole di emotion della riga e il contenitore che la avvolge. Sotto la larghezza
    // di quattro celle da 4,2 rem (e tre spazi da 6 px) la riga passa a due colonne, sotto quella di due celle a una
    expect(isInlineContainer(row.parentElement)).toBe(true);
    expect(containerRulesOf(row)).toEqual([
      { query: '(max-width: calc(16.8rem + 18px - 0.01px))', body: 'grid-template-columns:repeat(2, minmax(0, 1fr));' },
      { query: '(max-width: calc(8.4rem + 6px - 0.01px))', body: 'grid-template-columns:repeat(1, minmax(0, 1fr));' },
    ]);
  });

  it('«a cedimento (min. 12)» nel campo delle ripetizioni: il padding laterale resta 14 px a 100% e si riduce a 2 px quando il testo cresce', async () => {
    await renderPhase200({ currentExercise: { exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', reps_min: 12, reps_max: null, to_failure: true }] } });
    const input = screen.getByLabelText('Ripetizioni');
    expect(input.getAttribute('placeholder')).toBe('a cedimento (min. 12)');
    // jsdom scarta i valori con max() dallo stile calcolato: si legge la regola che emotion ha scritto per il campo delle ripetizioni
    // (non per un altro elemento della pagina)
    const field = input.closest('.MuiTextField-root');
    expect(inputRulesOf(field)).toContain('padding-left:max(2px, calc(14px - (1rem - 16px)))');
    expect(inputRulesOf(field)).toContain('padding-right:max(2px, calc(14px - (1rem - 16px)))');
    expect(inputRulesOf(screen.getByLabelText('Peso (kg)').closest('.MuiTextField-root'))).not.toContain('max(2px');
  });

  it('«a cedimento (min. 12)»: la cella delle ripetizioni non scende sotto i 288 px a 200% (base che cresce con il testo), così il segnaposto con un minimo a due cifre non si taglia', async () => {
    await renderPhase200({ currentExercise: { exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', reps_min: 12, reps_max: null, to_failure: true }] } });
    const cell = screen.getByLabelText('Ripetizioni').closest('.MuiTextField-root').parentElement;
    // (1rem - 16px) vale 0 a 100% e 16px a 200%. La base sta dentro lo shorthand `flex`: un altro `flex` (quello di FIELD_IN_ROW,
    // se l'ordine dello spread si invertisse) la annullerebbe e il test lo vedrebbe. A 100% la base è quella di prima, 7,5 rem
    expect(ownRulesOf(cell)).toContain('flex:1 1 max(7.5rem, calc((1rem - 16px) * 18))');
    expect(ownRulesOf(cell)).not.toContain('flex:1 1 7.5rem');
  });
});

// La base del campo delle ripetizioni segue il segnaposto vero (testo, lingua, dimensione del carattere): jsdom non fa il layout, si
// controlla la struttura che lo produce, la prova vera è la misura in browser
describe('segnaposto «a cedimento»: la larghezza minima segue il suo testo', () => {
  const failure = (min) => ({ currentExercise: { exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', reps_min: min, reps_max: null, to_failure: true }] } });
  const renderFailure = async (min, lang = 'it') => {
    await i18n.changeLanguage(lang);
    render(<ThemeModeProvider><WorkoutPhase {...props} {...failure(min)} /></ThemeModeProvider>);
    const field = screen.getByLabelText(lang === 'en' ? 'Reps' : 'Ripetizioni').closest('.MuiTextField-root');
    return { field, cell: field.parentElement, weight: screen.getByLabelText(lang === 'en' ? 'Weight (kg)' : 'Peso (kg)').closest('.MuiTextField-root') };
  };
  const ruler = (cell) => cell.querySelector(':scope > [aria-hidden="true"]');

  it.each([
    [12, 'it', 'a cedimento (min. 12)'],
    [6, 'it', 'a cedimento (min. 6)'],
    [null, 'it', 'a cedimento'],
    [12, 'en', 'to failure (min 12)'],
  ])('minimo %s in %s: nella stessa cella del campo c\'è un elemento nascosto con lo stesso testo del segnaposto (%s), che ne fissa la larghezza minima', async (min, lang, text) => {
    const { field, cell } = await renderFailure(min, lang);
    expect(field.querySelector('input').getAttribute('placeholder')).toBe(text);
    expect(getComputedStyle(cell).display).toBe('grid');
    const hidden = ruler(cell);
    expect(hidden.textContent).toBe(text);
    // Le regole proprie dell'elemento, non lo stile calcolato: `visibility` si eredita e il Fade del Focus la imposta da sé
    expect(ownRulesOf(hidden)).toContain('visibility:hidden');
    expect(getComputedStyle(hidden).whiteSpace).toBe('nowrap');
    expect(getComputedStyle(hidden).gridArea.replace(/\s/g, '')).toBe('1/1');
    // Il perché di ogni regola: FieldFitToText
    expect(ownRulesOf(cell)).toContain('min-width:min-content');
    expect(getComputedStyle(field).gridArea.replace(/\s/g, '')).toBe('1/1');
    expect(ownRulesOf(field)).toContain('width:0');
    expect(ownRulesOf(field)).toContain('min-width:100%');
  });

  it('l\'elemento nascosto ha il carattere del segnaposto (0,85 rem, peso 500, quello del campo per il resto) e lo stesso padding laterale, che a 200% si riduce', async () => {
    const { field, cell } = await renderFailure(12);
    const hidden = ruler(cell);
    expect(ownRulesOf(hidden)).toContain('padding-left:max(2px, calc(14px - (1rem - 16px)))');
    expect(ownRulesOf(hidden)).toContain('padding-right:max(2px, calc(14px - (1rem - 16px)))');
    expect(ownRulesOf(hidden)).toContain('font-size:1.2rem');
    const text = hidden.firstElementChild;
    expect(text.textContent).toBe('a cedimento (min. 12)');
    expect(ownRulesOf(text)).toContain('font-size:0.85rem');
    expect(ownRulesOf(text)).toContain('font-weight:500');
    expect(inputRulesOf(field)).toContain('padding-left:max(2px, calc(14px - (1rem - 16px)))');
  });

  // Il tetto e il perché: FieldFitToText (a 200% un minimo a tre cifre, fino a 250, è più largo della riga)
  it.each([6, 12, 100, 250])('minimo %s: l\'elemento nascosto non è più largo della riga della pagina (100vw meno i due margini), così oltre quella larghezza il segnaposto si taglia ma la pagina non scorre', async (min) => {
    const { cell } = await renderFailure(min);
    expect(ownRulesOf(ruler(cell))).toContain('max-width:calc(100vw - 2 * 16px)');
    expect(ownRulesOf(ruler(cell))).toContain('overflow:clip');
    expect(ownRulesOf(ruler(cell))).not.toContain('overflow:hidden');
  });

  it('la base della cella a 100% è quella di prima (7,5 rem) e il peso non cambia: quando il segnaposto ha bisogno di più spazio, il peso prende quello che resta', async () => {
    const { cell, weight } = await renderFailure(12);
    expect(ownRulesOf(cell)).toContain('flex:1 1 max(7.5rem, calc((1rem - 16px) * 18))');
    expect(ownRulesOf(weight)).toContain('flex:1 1 7.5rem');
    expect(ownRulesOf(weight)).toContain('min-width:0');
    expect(cell.parentElement).toBe(weight.parentElement);
  });

  it('con un obiettivo normale la cella è come il campo di prima: base 7,5 rem, minimo 0, nessun elemento nascosto', async () => {
    await i18n.changeLanguage('it');
    render(<ThemeModeProvider><WorkoutPhase {...props} /></ThemeModeProvider>);
    const field = screen.getByLabelText('Ripetizioni').closest('.MuiTextField-root');
    const cell = field.parentElement;
    expect(ruler(cell)).toBeNull();
    expect(ownRulesOf(cell)).toContain('flex:1 1 7.5rem');
    expect(ownRulesOf(cell)).toContain('min-width:0');
    expect(ownRulesOf(cell)).not.toContain('min-content');
  });

  it('il campo non si smonta passando da una serie normale a una a cedimento (il fuoco e il testo scritto restano)', async () => {
    await i18n.changeLanguage('it');
    const { rerender } = render(<ThemeModeProvider><WorkoutPhase {...props} /></ThemeModeProvider>);
    const input = screen.getByLabelText('Ripetizioni');
    rerender(<ThemeModeProvider><WorkoutPhase {...props} {...failure(12)} /></ThemeModeProvider>);
    expect(screen.getByLabelText('Ripetizioni')).toBe(input);
  });
});

// Il peso suggerito (#235): una riga di testo sotto i campi di peso e ripetizioni, non più un bottone nel riquadro «Ultima volta»
describe('peso suggerito: riga sotto i campi', () => {
  const NB = '\u00a0';
  const MINUS = '\u2212';
  const line = () => screen.getByRole('group', { name: /^(Peso suggerito|Suggested weight)$/ });
  const renderLine = async (suggestion, extra = {}, lang = 'it') => {
    await i18n.changeLanguage(lang);
    return render(<ThemeModeProvider><WorkoutPhase {...props} exerciseTransition techniqueOn weightUnit="kg" suggestion={suggestion} {...extra} /></ThemeModeProvider>);
  };
  const up = { type: 'up', suggestedKg: 62.5, lastKg: 60 };

  it.each([
    ['sali con il numero', up, '62.5', `↑ +2,5${NB}kg rispetto all'ultima volta · Perché?`],
    ['sali di uno scatto', { type: 'up_step', suggestedKg: null, lastKg: 40 }, '', '↑ Sali di uno scatto · Perché?'],
    ['resta', { type: 'stay', suggestedKg: 60, lastKg: 60 }, '60', `= Stesso peso dell'ultima volta · Perché?`],
    ['resta senza criterio', { type: 'stay_no_criterion', suggestedKg: 60, lastKg: 60 }, '60', `= Stesso peso dell'ultima volta · Perché?`],
    ['torna a X', { type: 'back', suggestedKg: 100, lastKg: 90 }, '100', `↑ Torna a 100${NB}kg · Perché?`],
    ['scarica a Y', { type: 'deload', suggestedKg: 90, lastKg: 100 }, '90', `↓ ${MINUS}10${NB}kg rispetto all'ultima volta · Perché?`],
    ['scarica di uno o due scatti', { type: 'deload_step', suggestedKg: null, lastKg: 40 }, '', '↓ Scarica di uno o due scatti · Perché?'],
  ])('%s: campo uguale al suggerito o vuoto', async (_name, suggestion, field, expected) => {
    await renderLine(suggestion, { weightInput: field });
    expect(line().textContent).toBe(expected);
  });

  it('i testi in inglese', async () => {
    await renderLine(up, { weightInput: '62.5' }, 'en');
    expect(line().textContent).toBe(`↑ +2.5${NB}kg vs last time · Why?`);
    cleanup();
    await renderLine({ type: 'up_step', suggestedKg: null, lastKg: 40 }, {}, 'en');
    expect(line().textContent).toBe('↑ Go up a notch · Why?');
    cleanup();
    await renderLine({ type: 'stay', suggestedKg: 60, lastKg: 60 }, { weightInput: '60' }, 'en');
    expect(line().textContent).toBe('= Same weight as last time · Why?');
    cleanup();
    await renderLine({ type: 'back', suggestedKg: 100, lastKg: 90 }, { weightInput: '100' }, 'en');
    expect(line().textContent).toBe(`↑ Back to 100${NB}kg · Why?`);
    cleanup();
    await renderLine({ type: 'deload', suggestedKg: 90, lastKg: 100 }, { weightInput: '90' }, 'en');
    expect(line().textContent).toBe(`↓ ${MINUS}10${NB}kg vs last time · Why?`);
    cleanup();
    await renderLine({ type: 'deload_step', suggestedKg: null, lastKg: 40 }, {}, 'en');
    expect(line().textContent).toBe('↓ Deload one or two steps · Why?');
    cleanup();
    await renderLine(up, { weightInput: '60' }, 'en');
    expect(line().textContent).toBe(`Suggested 62.5${NB}kg · Use · Why?`);
  });

  it('peso scritto diverso dal suggerito: «Suggerito 62,5 kg · Usa · Perché?»', async () => {
    await renderLine(up, { weightInput: '60' });
    expect(line().textContent).toBe(`Suggerito 62,5${NB}kg · Usa · Perché?`);
  });

  it('la forma «Suggerito» vale per ogni tipo con un numero: resta, torna a, scarica a', async () => {
    await renderLine({ type: 'stay', suggestedKg: 60, lastKg: 60 }, { weightInput: '55' });
    expect(line().textContent).toBe(`Suggerito 60${NB}kg · Usa · Perché?`);
    cleanup();
    await renderLine({ type: 'back', suggestedKg: 100, lastKg: 90 }, { weightInput: '95' });
    expect(line().textContent).toBe(`Suggerito 100${NB}kg · Usa · Perché?`);
    cleanup();
    await renderLine({ type: 'deload', suggestedKg: 90, lastKg: 100 }, { weightInput: '100' });
    expect(line().textContent).toBe(`Suggerito 90${NB}kg · Usa · Perché?`);
  });

  it('in kg il confronto è al centesimo, come si salva: 62,504 è 62,5, 62,51 è un altro peso', async () => {
    await renderLine(up, { weightInput: '62.504' });
    expect(line().textContent).toBe(`↑ +2,5${NB}kg rispetto all'ultima volta · Perché?`);
    cleanup();
    await renderLine(up, { weightInput: '62.501' });
    expect(line().textContent).toBe(`↑ +2,5${NB}kg rispetto all'ultima volta · Perché?`);
    cleanup();
    await renderLine(up, { weightInput: '62.51' });
    expect(line().textContent).toBe(`Suggerito 62,5${NB}kg · Usa · Perché?`);
    // Il mezzo centesimo arrotonda per eccesso: 62,505 è 62,51 (un altro peso), 62,495 è 62,5
    cleanup();
    await renderLine(up, { weightInput: '62.505' });
    expect(line().textContent).toBe(`Suggerito 62,5${NB}kg · Usa · Perché?`);
    cleanup();
    await renderLine(up, { weightInput: '62.495' });
    expect(line().textContent).toBe(`↑ +2,5${NB}kg rispetto all'ultima volta · Perché?`);
  });

  it('senza numero (sali o scarica di uno scatto) la riga resta nella prima forma anche se nel campo c\'è un peso', async () => {
    await renderLine({ type: 'up_step', suggestedKg: null, lastKg: 40 }, { weightInput: '42' });
    expect(line().textContent).toBe('↑ Sali di uno scatto · Perché?');
    cleanup();
    await renderLine({ type: 'deload_step', suggestedKg: null, lastKg: 40 }, { weightInput: '35' });
    expect(line().textContent).toBe('↓ Scarica di uno o due scatti · Perché?');
  });

  it('campo vuoto o non valido: prima forma', async () => {
    await renderLine(up, { weightInput: '' });
    expect(line().textContent).toBe(`↑ +2,5${NB}kg rispetto all'ultima volta · Perché?`);
    cleanup();
    // In libbre un testo che non è un decimale semplice non è un peso
    await renderLine({ type: 'up', suggestedKg: 102.06, lastKg: 99.79 }, { weightUnit: 'lb', weightInput: '12abc', weightValid: false });
    expect(line().textContent).toBe(`↑ +5${NB}lb rispetto all'ultima volta · Perché?`);
  });

  it('«Usa» sposta il fuoco su «Perché?»: il bottone sparisce con il cambio di forma e il fuoco non cade sulla pagina', async () => {
    await renderLine(up, { weightInput: '60', onUseSuggested: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Usa 62,5\u00a0kg' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Perché\?/ }));
  });

  it('«Suggerito 62,5 kg»: il peso è in grassetto e nel colore del testo principale, il resto in colore secondario', async () => {
    await renderLine(up, { weightInput: '60' });
    const weight = within(line()).getByText('62,5 kg');
    expect(weight.tagName).toBe('STRONG');
    expect(getComputedStyle(weight).fontWeight).toBe('700');
    expect(getComputedStyle(weight).color).not.toBe(getComputedStyle(line()).color);
    cleanup();
    // La prima forma non ha grassetti
    await renderLine(up, { weightInput: '62.5' });
    expect(line().querySelector('strong')).toBeNull();
  });

  it('«Usa» scrive nel campo il peso suggerito in kg (come stringa, il formato del precompilato)', async () => {
    const onUseSuggested = vi.fn();
    await renderLine(up, { weightInput: '60', onUseSuggested });
    fireEvent.click(screen.getByRole('button', { name: 'Usa 62,5\u00a0kg' }));
    expect(onUseSuggested).toHaveBeenCalledTimes(1);
    expect(onUseSuggested).toHaveBeenCalledWith('62.5');
  });

  it('in libbre: la differenza e il peso suggerito sono in lb, il confronto col campo è in lb', async () => {
    // 220 lb = 99,79 kg, 225 lb = 102,06 kg
    const lb = { type: 'up', suggestedKg: 102.06, lastKg: 99.79 };
    await renderLine(lb, { weightUnit: 'lb', weightInput: '225' });
    expect(line().textContent).toBe(`↑ +5${NB}lb rispetto all'ultima volta · Perché?`);
    cleanup();
    await renderLine(lb, { weightUnit: 'lb', weightInput: '220' });
    expect(line().textContent).toBe(`Suggerito 225${NB}lb · Usa · Perché?`);
    cleanup();
    // Il campo si salva e si rilegge al quarto di libbra: 225,1 è 225
    await renderLine(lb, { weightUnit: 'lb', weightInput: '225,1' });
    expect(line().textContent).toBe(`↑ +5${NB}lb rispetto all'ultima volta · Perché?`);
    cleanup();
    await renderLine(lb, { weightUnit: 'lb', weightInput: '225,5' });
    expect(line().textContent).toBe(`Suggerito 225${NB}lb · Usa · Perché?`);
    cleanup();
    await renderLine({ type: 'deload', suggestedKg: 90.72, lastKg: 99.79 }, { weightUnit: 'lb', weightInput: '200' });
    expect(line().textContent).toBe(`↓ ${MINUS}20${NB}lb rispetto all'ultima volta · Perché?`);
    cleanup();
    await renderLine({ type: 'deload', suggestedKg: 90.72, lastKg: 99.79 }, { weightUnit: 'lb', weightInput: '205' });
    expect(line().textContent).toBe(`Suggerito 200${NB}lb · Usa · Perché?`);
  });

  it('senza suggerimento (strumento spento, niente storico) la riga non c\'è', async () => {
    await renderLine(null, { weightInput: '60' });
    expect(screen.queryByRole('group', { name: 'Peso suggerito' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Perché/ })).toBeNull();
  });

  it('il riquadro «Ultima volta» non ha più il bottone: la riga sta fuori, dopo i campi e prima della riga delle tecniche', async () => {
    const lastSession = { sets: [{ weight: 60, reps: 8 }] };
    await renderLine(up, { weightInput: '62.5', lastSession });
    const box = screen.getByRole('list').parentElement.parentElement;
    expect(box.querySelector('button')).toBeNull();
    expect(box.contains(line())).toBe(false);
    const weightField = screen.getByLabelText('Peso (kg)').closest('.MuiTextField-root');
    const technique = screen.getByRole('group', { name: 'Tecnica di intensità' });
    expect(weightField.parentElement.compareDocumentPosition(line()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line().compareDocumentPosition(technique) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('«Perché?» apre la spiegazione di sempre, con titolo, testo e i due bottoni', async () => {
    await renderLine(up, { weightInput: '62.5' });
    const why = screen.getByRole('button', { name: /^Perché\?/ });
    expect(why.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(why);
    const dialog = await screen.findByRole('dialog', { name: 'Peso suggerito' });
    within(dialog).getByText('L\'ultima volta hai raggiunto l\'obiettivo in tutte le serie a 60 kg. Prova 62,5 kg.');
    within(dialog).getByRole('button', { name: 'Non suggerire più' });
    within(dialog).getByRole('button', { name: 'Ok' });
  });

  it('«Usa» e «Perché?» sono bottoni veri con area di tocco di almeno 44 px, la freccia e i separatori sono muti', async () => {
    await renderLine(up, { weightInput: '60' });
    for (const name of [/^Usa /, /^Perché\?/]) {
      const button = screen.getByRole('button', { name });
      expect(button.tagName).toBe('BUTTON');
      expect(parseInt(getComputedStyle(button).minHeight, 10)).toBeGreaterThanOrEqual(44);
      // Area di tocco 44 x 44 senza spazio vuoto a vista: il bottone è largo quanto la sua parola (niente padding), la larghezza in più
      // è un ::after centrato, così gli spazi attorno ai «·» sono quelli dei separatori e uguali per ogni parte
      expect(getComputedStyle(button).paddingLeft).toBe('0px');
      expect(getComputedStyle(button).paddingRight).toBe('0px');
      expect(pseudoRulesOf(button, '::after')).toContain('width:max(100%, 44px)');
      expect(pseudoRulesOf(button, '::after')).toContain('left:50%');
      // Il carattere è quello della riga (un <button> nativo non lo eredita da solo): `font: inherit` e poi il peso 600
      const rules = ownRulesOf(button);
      expect(rules).toContain('font:inherit');
      expect(rules.lastIndexOf('font-size')).toBeLessThan(rules.lastIndexOf('font:inherit'));
      expect(rules.lastIndexOf('font-weight:600')).toBeGreaterThan(rules.lastIndexOf('font:inherit'));
      // Come gli altri link-bottone: angoli del contorno del fuoco arrotondati e sottolineatura staccata
      expect(rules).toMatch(/border-radius:/);
      expect(rules).toContain('text-underline-offset:3px');
      // Il contorno del fuoco da tastiera (2 px a distanza 2 px) tocca i «·» a 4 px: nella riga si avvicina di un pixel
      // (la regola del tema è `.Mui-focusVisible{outline-offset:2px}`: quella della riga viene dopo e vince)
      const focus = pseudoRulesOf(button, '.Mui-focusVisible');
      expect(focus.slice(focus.lastIndexOf('outline-offset'))).toMatch(/^outline-offset:1px/);
      // Il bottone alto 44 px sta sulla linea di base della riga, non al centro
      expect(rules).toContain('vertical-align:baseline');
      expect(getComputedStyle(button).textDecoration).toContain('underline');
      // La parola di un bottone resta intera, anche se il testo della riga si spezza dentro le parole lunghe
      expect(getComputedStyle(button).overflowWrap).toBe('normal');
    }
    cleanup();
    await renderLine(up, { weightInput: '62.5' });
    const hidden = [...line().querySelectorAll('[aria-hidden="true"]')].map((el) => el.textContent.trim());
    expect(hidden).toContain('↑');
    expect(hidden).toContain('·');
  });

  it('la riga cambia mentre si scrive il peso: non è una regione annunciata', async () => {
    await renderLine(up, { weightInput: '60' });
    expect(line().closest('[aria-live], [role="status"], [role="alert"], [role="log"]')).toBeNull();
    expect(line().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('testo al 200% e 320 px: la riga va a capo, anche dentro una parola lunga, e non esce dallo schermo', async () => {
    await renderLine(up, { weightInput: '60' });
    expect(getComputedStyle(line()).whiteSpace).not.toMatch(/nowrap|pre/);
    expect(getComputedStyle(line()).overflowWrap).toBe('anywhere');
    // I due bottoni sono in riga con il testo: la riga non è un contenitore a larghezza fissa
    expect(getComputedStyle(line()).display).toBe('block');
    // A 320 px la prima forma va a capo in due righe: «balance» le divide pari
    expect(ownRulesOf(line())).toContain('text-wrap:balance');
  });
});

// La riga unica dei dischi (#149) al posto di quella del peso suggerito: quando c'è e quando resta quella di #235
describe('dischi: la riga sotto i campi', () => {
  const NB = '\u00a0';
  const up = { type: 'up', suggestedKg: 100, lastKg: 97.5 };
  const bar = { barKey: 'olympic', shown: true, onChooseBar: noop };
  const onUseSuggested = vi.fn();
  const onDisableSuggested = vi.fn();
  const onSuggestedOff = vi.fn();
  beforeEach(async () => {
    await i18n.changeLanguage('it');
    auth.value = { user: { id: 1, plate_setup: null }, weightUnit: 'kg', updateUser: noop };
    onUseSuggested.mockClear();
    onDisableSuggested.mockReset();
    onSuggestedOff.mockClear();
  });
  const renderPhase = (extra = {}) => render(
    <ThemeModeProvider>
      <WorkoutPhase {...props} exerciseTransition weightUnit="kg" weightInput="100" canEditSession plates={bar} suggestion={null}
        onUseSuggested={onUseSuggested} onDisableSuggested={onDisableSuggested} onSuggestedOff={onSuggestedOff} {...extra} />
    </ThemeModeProvider>,
  );
  const platesLine = () => screen.queryByTestId('plates-line');
  const oldLine = () => screen.queryByRole('group', { name: 'Peso suggerito' });
  const row = () => within(platesLine()).getByRole('button', { name: /^Per lato/ });
  const flat = (text) => text.replaceAll(NB, ' ');

  it('bilanciere con un peso nel campo: la riga dei dischi, e quella di #235 non c\'è', () => {
    renderPhase({ suggestion: up });
    expect(flat(platesLine().textContent)).toBe('Per lato 20 · 20 · ↑ +2,5 kg');
    expect(oldLine()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Perché\?/ })).toBeNull();
  });

  it('senza suggerimento: solo i dischi', () => {
    renderPhase();
    expect(flat(platesLine().textContent)).toBe('Per lato 20 · 20');
  });

  it('strumento «Dischi» spento (nessuna scelta di bilanciere per la pagina): resta la riga di #235', () => {
    renderPhase({ plates: null, suggestion: up });
    expect(platesLine()).toBeNull();
    expect(flat(oldLine().textContent)).toBe('↑ +2,5 kg rispetto all\'ultima volta · Perché?');
  });

  it('strumento spento e senza suggerimento: nessuna riga', () => {
    renderPhase({ plates: null });
    expect(platesLine()).toBeNull();
    expect(oldLine()).toBeNull();
  });

  it('macchina senza una scelta dalla finestra: resta la riga di #235', () => {
    renderPhase({ plates: { barKey: 'none', shown: false, onChooseBar: noop }, suggestion: up });
    expect(platesLine()).toBeNull();
    expect(oldLine()).toBeTruthy();
  });

  it('macchina con una scelta: la riga dei dischi, col bilanciere scelto', () => {
    renderPhase({ plates: { barKey: 'ez', shown: true, onChooseBar: noop } });
    expect(flat(platesLine().textContent)).toBe('Per lato 20 · 20 · 5');
  });

  it('campo vuoto, zero o non valido: resta la riga di #235 (la forma «da usare»)', () => {
    renderPhase({ weightInput: '', suggestion: up });
    expect(platesLine()).toBeNull();
    expect(flat(oldLine().textContent)).toBe('↑ +2,5 kg rispetto all\'ultima volta · Perché?');
    cleanup();
    renderPhase({ weightInput: '0', suggestion: up });
    expect(platesLine()).toBeNull();
    expect(oldLine()).toBeTruthy();
  });

  it('campo vuoto e nessun suggerimento: nessuna riga', () => {
    renderPhase({ weightInput: '' });
    expect(platesLine()).toBeNull();
    expect(oldLine()).toBeNull();
  });

  it('serie di riscaldamento: ci sono i dischi (senza suggerimento, solo quelli)', () => {
    renderPhase({ weightInput: '60', currentSlot: { isWarmup: true, warmupIndex: 0, warmupCount: 1, workingIndex: 0, workingCount: 1 } });
    expect(flat(platesLine().textContent)).toBe('Per lato 20');
  });

  it('la riga sta dopo i campi e prima del pulsante «Conferma serie»', () => {
    renderPhase();
    const reps = screen.getByLabelText('Ripetizioni');
    const confirm = screen.getByRole('button', { name: 'Conferma serie' });
    expect(reps.compareDocumentPosition(platesLine()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(platesLine().compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('il clic sulla riga apre la finestra «Dischi», con la spiegazione sotto «Bilancieri e dischi»', () => {
    renderPhase({ suggestion: up });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(row());
    const dialog = screen.getByRole('dialog', { name: 'Dischi' });
    expect(within(dialog).getByRole('heading', { level: 3, name: `Perché 100${NB}kg` })).toBeTruthy();
  });

  it('«Usa» scrive il suggerito e non apre la finestra', () => {
    renderPhase({ weightInput: '95', suggestion: up });
    fireEvent.click(screen.getByRole('button', { name: `Usa 100${NB}kg` }));
    expect(onUseSuggested).toHaveBeenCalledWith('100');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Chiudi» riporta il fuoco sul bottone della riga', async () => {
    renderPhase({ suggestion: up });
    fireEvent.click(row());
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(row());
  });

  it('aperta dal menu «⋯» la finestra ha la stessa spiegazione, e alla chiusura il fuoco torna su «⋯»', async () => {
    renderPhase({ suggestion: up });
    const more = screen.getByRole('button', { name: 'Altre azioni' });
    fireEvent.click(more);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Dischi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dischi' });
    expect(within(dialog).getByRole('heading', { level: 3, name: `Perché 100${NB}kg` })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  // Una macchina con un bilanciere personalizzato scelto: eliminato dall'editor, la scelta non vale più e la riga dei dischi sparisce
  const gone = { barKey: 'none', shown: false, onChooseBar: noop };
  const rerenderWith = (rerender, extra) => rerender(
    <ThemeModeProvider>
      <WorkoutPhase {...props} exerciseTransition weightUnit="kg" weightInput="100" canEditSession plates={bar} suggestion={null}
        onUseSuggested={onUseSuggested} onDisableSuggested={onDisableSuggested} onSuggestedOff={onSuggestedOff} {...extra} />
    </ThemeModeProvider>,
  );

  it('la riga sparisce a finestra aperta (bilanciere eliminato dall\'editor): alla chiusura il fuoco va al campo del peso', async () => {
    const { rerender } = renderPhase();
    fireEvent.click(row());
    rerenderWith(rerender, { plates: gone });
    expect(platesLine()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByLabelText('Peso (kg)'));
  });

  it('aperta dal menu «⋯» il fuoco torna su «⋯» anche se la riga sparisce', async () => {
    const { rerender } = renderPhase();
    const more = screen.getByRole('button', { name: 'Altre azioni' });
    fireEvent.click(more);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Dischi' }));
    await screen.findByRole('dialog', { name: 'Dischi' });
    rerenderWith(rerender, { plates: gone });
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  it('senza suggerimento la finestra non ha la sezione «Perché»', () => {
    renderPhase();
    fireEvent.click(row());
    expect(within(screen.getByRole('dialog', { name: 'Dischi' })).queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('«Non suggerire più» dalla finestra «Dischi»: se riesce la finestra si chiude e parte l\'avviso', async () => {
    onDisableSuggested.mockResolvedValue(true);
    renderPhase({ suggestion: up });
    fireEvent.click(row());
    fireEvent.click(screen.getByRole('button', { name: 'Non suggerire più' }));
    await waitFor(() => expect(onSuggestedOff).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Non suggerire più» non riuscito: la finestra resta e l\'errore si vede', async () => {
    onDisableSuggested.mockResolvedValue(false);
    renderPhase({ suggestion: up });
    fireEvent.click(row());
    fireEvent.click(screen.getByRole('button', { name: 'Non suggerire più' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.'));
    expect(screen.getByRole('dialog', { name: 'Dischi' })).toBeTruthy();
    expect(onSuggestedOff).not.toHaveBeenCalled();
  });

  it('la finestra della riga di #235 non cambia: «Perché?» apre ancora la sua spiegazione quando la riga dei dischi non c\'è', () => {
    renderPhase({ plates: null, suggestion: up });
    fireEvent.click(screen.getByRole('button', { name: /^Perché\?/ }));
    const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
    expect(dialog.textContent).toContain('Prova 100');
    expect(within(dialog).getByRole('button', { name: 'Non suggerire più' })).toBeTruthy();
  });

  describe('la X della finestra «Peso suggerito»', () => {
    const openWhy = () => {
      renderPhase({ plates: null, suggestion: up });
      fireEvent.click(screen.getByRole('button', { name: /^Perché\?/ }));
      return screen.getByRole('dialog', { name: 'Peso suggerito' });
    };

    it('è in testata; «Non suggerire più» e «Ok» restano in fondo', () => {
      expectXInHeader(openWhy(), ['Non suggerire più', 'Ok']);
    });

    it('chiude come «Ok»', async () => {
      fireEvent.click(closeX(openWhy()));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(onDisableSuggested).not.toHaveBeenCalled();
    });

    it('mentre «Non suggerire più» salva la X è aria-disabled e non chiude, come «Ok» che è spento', async () => {
      onDisableSuggested.mockReturnValue(new Promise(() => {}));
      const dialog = openWhy();
      fireEvent.click(screen.getByRole('button', { name: 'Non suggerire più' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Ok' }).disabled).toBe(true));
      expectXBlocked(dialog);
      expect(screen.getByRole('dialog', { name: 'Peso suggerito' })).toBeTruthy();
    });
  });
});
