// Picker del Focus: l'attrezzo si legge nella lingua dell'utente, mai come slug grezzo ("corpo_libero").
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import i18n from '../i18n';
import FocusExercisePicker from './FocusExercisePicker';
import { json } from '../test/dom';
import { FIELD_INPUT_PADDING_Y } from '../theme/fieldHeight';
import { wrapsOnlyInNarrowContainer } from '../test/dialogWrap';
import { isInlineContainer, ownRulesOf } from '../test/containerCss';
import { expectXInHeader, closeX, DISMISS_GESTURES } from '../test/closeX';

const CATALOG = [
  { id: 20, name: 'Plank', muscle_group: 'addome', equipment: 'corpo_libero' },
  { id: 21, name: 'Panca piana', muscle_group: 'petto', equipment: 'bilanciere' },
];

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ records: CATALOG })))); });
afterEach(() => { vi.unstubAllGlobals(); });

const apri = async () => {
  render(<FocusExercisePicker open mode="add" onClose={() => {}} onPick={() => {}} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

describe('FocusExercisePicker · attrezzo', () => {
  it('nella lista e nell\'esercizio scelto mostra l\'etichetta in italiano, non lo slug', async () => {
    await apri();
    expect(screen.getByText(/Corpo libero/)).toBeTruthy();
    expect(screen.queryByText(/corpo_libero/)).toBeNull();
    fireEvent.click(screen.getByText('Plank'));
    expect(screen.getByText(/Corpo libero/)).toBeTruthy();
    expect(screen.queryByText(/corpo_libero/)).toBeNull();
  });

  it('in inglese mostra l\'etichetta inglese', async () => {
    await i18n.changeLanguage('en');
    await apri();
    expect(screen.getByText(/Bodyweight/)).toBeTruthy();
    fireEvent.click(screen.getByText('Plank'));
    expect(screen.getByText(/Bodyweight/)).toBeTruthy();
    expect(screen.queryByText(/corpo_libero/)).toBeNull();
  });
});

describe('FocusExercisePicker · testo al 200%', () => {
  it('la finestra spezza le parole lunghe e il titolo lascia il posto al bottone di chiusura', async () => {
    await i18n.changeLanguage('it');
    await apri();
    expect(getComputedStyle(screen.getByRole('dialog')).overflowWrap).toBe('anywhere');
    expect(getComputedStyle(screen.getByRole('button', { name: 'Chiudi' })).flexShrink).toBe('0');
  });

  it('serie, ripetizioni e recupero vanno a capo invece di uscire, e i bottoni pure', async () => {
    await i18n.changeLanguage('it');
    await apri();
    fireEvent.click(screen.getByText('Plank'));
    // Ogni campo sta in una cella, che è l'elemento della riga
    const row = screen.getByLabelText('Serie').closest('.MuiFormControl-root').parentElement.parentElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    expect(wrapsOnlyInNarrowContainer(screen.getByRole('button', { name: 'Indietro' }).parentElement)).toBe(true);
    // Dialogo fullWidth: il contenitore è la finestra (Paper), non la radice a tutto schermo (a 768 px la radice è larga 24rem a 200%)
    expect(isInlineContainer(screen.getByRole('dialog'))).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(false);
  });

  it('la ricerca è un campo che può andare a capo («Cerca un esercizio» non sta in una riga): Invio non aggiunge una riga', async () => {
    await i18n.changeLanguage('it');
    await apri();
    const search = screen.getByRole('textbox', { name: 'Cerca un esercizio' });
    expect(search.tagName).toBe('TEXTAREA');
    expect(fireEvent.keyDown(search, { key: 'Enter' })).toBe(false);
  });

  it('a 100% la ricerca resta alta come un campo del tema (44px): il padding verticale va sulla radice del campo di più righe e l\'icona (24px) ha margini di -0,5px', async () => {
    await i18n.changeLanguage('it');
    await apri();
    const root = screen.getByRole('textbox', { name: 'Cerca un esercizio' }).closest('.MuiOutlinedInput-root');
    expect(getComputedStyle(root).paddingTop).toBe(FIELD_INPUT_PADDING_Y);
    expect(getComputedStyle(root).paddingBottom).toBe(FIELD_INPUT_PADDING_Y);
    const icon = root.querySelector('svg[data-testid="SearchIcon"]');
    expect(getComputedStyle(icon).marginTop).toBe('-0.5px');
    expect(getComputedStyle(icon).marginBottom).toBe('-0.5px');
  });

  it.each([
    ['panca\r\npiana'],
    ['panca \npiana'],
    ['panca\n   piana'],
    ['panca \r\n piana'],
  ])('un testo incollato con un a capo diventa una riga sola: %j trova «Panca piana»', async (pasted) => {
    await i18n.changeLanguage('it');
    await apri();
    const search = screen.getByRole('textbox', { name: 'Cerca un esercizio' });
    fireEvent.change(search, { target: { value: pasted } });
    expect(search.value).toBe('panca piana');
    expect(screen.getByText('Panca piana')).toBeTruthy();
  });

  it('la ricerca non ha enterkeyhint: la tastiera del telefono non mostra il tasto «Cerca»', async () => {
    await i18n.changeLanguage('it');
    await apri();
    expect(screen.getByRole('textbox', { name: 'Cerca un esercizio' }).getAttribute('enterkeyhint')).toBeNull();
  });
});

// La larghezza minima di ogni campo segue la sua etichetta (testo, lingua): jsdom non fa il layout, si controlla la struttura che la
// produce, la prova vera è la misura in browser
describe('FocusExercisePicker · etichette dei campi', () => {
  const apriScelto = async (lang) => {
    await i18n.changeLanguage(lang);
    await apri();
    fireEvent.click(screen.getByText('Plank'));
  };
  const cells = (labels) => labels.map((label) => {
    const field = screen.getByLabelText(label).closest('.MuiFormControl-root');
    return { field, cell: field.parentElement, ruler: field.parentElement.querySelector(':scope > [aria-hidden="true"]') };
  });

  it.each([
    ['it', ['Serie', 'Ripetizioni', 'Recupero (s)']],
    ['en', ['Sets', 'Reps', 'Rest (s)']],
  ])('in %s ogni campo sta in una cella con un elemento nascosto con il testo della sua etichetta, che ne fissa la larghezza minima', async (lang, labels) => {
    await apriScelto(lang);
    for (const { cell, field, ruler } of cells(labels)) {
      const label = field.querySelector('label').textContent;
      expect(ruler.textContent).toBe(label);
      expect(ownRulesOf(ruler)).toContain('visibility:hidden');
      expect(getComputedStyle(ruler).whiteSpace).toBe('nowrap');
      expect(getComputedStyle(ruler).gridArea.replace(/\s/g, '')).toBe('1/1');
      // L'etichetta del tema è alta 14 px, peso 600 (ThemeModeContext, MuiInputLabel): l'elemento nascosto ha lo stesso carattere
      expect(ownRulesOf(ruler)).toContain('font-size:0.875rem');
      expect(ownRulesOf(ruler)).toContain('font-weight:600');
      // La cella è l'elemento della riga: base 3,75 rem come prima, non scende sotto il testo; il campo la riempie senza misurarla
      expect(getComputedStyle(cell).display).toBe('grid');
      expect(ownRulesOf(cell)).toContain('flex:1 1 3.75rem');
      expect(ownRulesOf(cell)).toContain('min-width:min-content');
      expect(getComputedStyle(field).gridArea.replace(/\s/g, '')).toBe('1/1');
      expect(ownRulesOf(field)).toContain('width:0');
      expect(ownRulesOf(field)).toContain('min-width:100%');
    }
  });

  it('i tre campi hanno la stessa base e nessun minimo in px: dove le etichette stanno, il layout è quello di prima', async () => {
    await apriScelto('it');
    for (const { cell } of cells(['Serie', 'Ripetizioni', 'Recupero (s)'])) {
      expect(ownRulesOf(cell)).not.toMatch(/min-width:min\(/);
      expect(ownRulesOf(cell)).not.toMatch(/\d+px/);
    }
  });

  // Le etichette sono corte: nessun tetto alla larghezza dell'elemento nascosto (quello dei segnaposti lunghi è di WorkoutPhase)
  it.each(['it', 'en'])('in %s l\'elemento nascosto non ha tetto alla larghezza', async (lang) => {
    await apriScelto(lang);
    for (const { ruler } of cells(lang === 'en' ? ['Sets', 'Reps', 'Rest (s)'] : ['Serie', 'Ripetizioni', 'Recupero (s)'])) {
      expect(ownRulesOf(ruler)).not.toContain('max-width');
      expect(ownRulesOf(ruler)).not.toContain('overflow');
    }
  });
});

describe('FocusExercisePicker · la X «Chiudi» in testata', () => {
  const mount = async (mode = 'add') => {
    const onClose = vi.fn();
    render(<FocusExercisePicker open mode={mode} currentExercise={{ exercise_id: 21, exercise_name: 'Panca piana', muscle_group: 'petto' }} onClose={onClose} onPick={() => {}} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return { onClose };
  };
  const dialogEl = () => screen.getByRole('dialog');

  it.each([['add', 'Aggiungi esercizio'], ['swap', 'Cambia esercizio']])('%s: la X sta fuori dall\'intestazione, che porta solo il titolo, ed è da 44 px', async (mode, title) => {
    await mount(mode);
    expectXInHeader(dialogEl());
    expect(within(dialogEl()).getByRole('heading', { name: title })).toBeTruthy();
    expect(getComputedStyle(closeX(dialogEl())).height).toBe('44px');
    expect(getComputedStyle(closeX(dialogEl())).width).toBe('44px');
  });

  it('con un esercizio scelto la X resta in testata e in fondo ci sono «Indietro» e «Aggiungi»', async () => {
    await mount();
    fireEvent.click(screen.getByText('Plank'));
    expectXInHeader(dialogEl(), ['Indietro', 'Aggiungi']);
  });

  it('la X, Esc e il clic fuori chiudono allo stesso modo: una chiamata a `onClose`', async () => {
    const { onClose } = await mount();
    fireEvent.click(closeX(dialogEl()));
    expect(onClose).toHaveBeenCalledTimes(1);
    for (const [, dismiss] of DISMISS_GESTURES) {
      onClose.mockClear();
      dismiss(dialogEl());
      expect(onClose).toHaveBeenCalledTimes(1);
    }
  });
});
