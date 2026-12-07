// Picker del Focus: l'attrezzo si legge nella lingua dell'utente, mai come slug grezzo ("corpo_libero").
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import i18n from '../i18n';
import FocusExercisePicker from './FocusExercisePicker';
import { json } from '../test/dom';
import { FIELD_INPUT_PADDING_Y } from '../theme/fieldHeight';
import { wrapsOnlyInNarrowContainer } from '../test/dialogWrap';
import { isInlineContainer, ownRulesOf } from '../test/containerCss';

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
    const row = screen.getByLabelText('Serie').closest('.MuiFormControl-root').parentElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    // Serie può restringersi fino a zero; gli altri due hanno un minimo che non supera la finestra (`min(…px, 100%)`, vedi sotto)
    expect(getComputedStyle(screen.getByLabelText('Serie').closest('.MuiFormControl-root')).minWidth).toBe('0px');
    expect(wrapsOnlyInNarrowContainer(screen.getByRole('button', { name: 'Indietro' }).parentElement)).toBe(true);
    // Dialogo fullWidth: il contenitore è la finestra (Paper), non la radice a tutto schermo (a 768 px la radice è larga 24rem a 200%)
    expect(isInlineContainer(screen.getByRole('dialog'))).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(false);
  });

  it('le etichette «Ripetizioni» (73 px) e «Recupero (s)» (88 px) non si tagliano: i due campi non scendono sotto i 76 e i 92 px, la base resta 3,75 rem', async () => {
    await i18n.changeLanguage('it');
    await apri();
    fireEvent.click(screen.getByText('Plank'));
    const field = (label) => screen.getByLabelText(label).closest('.MuiFormControl-root');
    // L'etichetta di un campo si taglia con l'ellissi se è più larga del campo. I tre campi hanno la stessa base (3,75 rem, 60 px) e si
    // dividono lo spazio in parti uguali finché ci stanno; il minimo (3 px sopra l'etichetta di Ripetizioni, 4 sopra quella di Recupero) conta
    // solo dove le parti uguali sarebbero più strette: a 390 px (278 px utili) escono circa 80, 80 e 92 px invece di 84, 84 e 84. Con i minimi i
    // tre campi chiedono 252 px con i due spazi da 12: a 360 px (248 px) il terzo va a capo, a 375 px restano in fila. A 200% la base (120 px)
    // è già sopra i minimi. `min()` con 100%: nella finestra più stretta dei minimi il campo non esce comunque
    for (const label of ['Serie', 'Ripetizioni', 'Recupero (s)']) {
      expect(ownRulesOf(field(label))).toContain('flex:1 1 3.75rem');
    }
    expect(getComputedStyle(field('Serie')).minWidth).toBe('0px');
    expect(ownRulesOf(field('Ripetizioni'))).toContain('min-width:min(76px, 100%)');
    expect(ownRulesOf(field('Recupero (s)'))).toContain('min-width:min(92px, 100%)');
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
