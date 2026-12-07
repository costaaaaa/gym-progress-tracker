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
    for (const label of ['Serie', 'Ripetizioni', 'Recupero (s)']) {
      expect(getComputedStyle(screen.getByLabelText(label).closest('.MuiFormControl-root')).minWidth).toBe('0px');
    }
    expect(wrapsOnlyInNarrowContainer(screen.getByRole('button', { name: 'Indietro' }).parentElement)).toBe(true);
    // Dialogo fullWidth: il contenitore è la finestra (Paper), non la radice a tutto schermo (a 768 px la radice è larga 24rem a 200%)
    expect(isInlineContainer(screen.getByRole('dialog'))).toBe(true);
    expect(isInlineContainer(screen.getByRole('dialog').closest('.MuiDialog-root'))).toBe(false);
  });

  it('a 100% i tre campi hanno una base di 76 px: l\'etichetta «Ripetizioni» (73 px) sta intera dove stanno in fila (da 364 px) e a 320 px vanno a capo; a 200% la base resta 3,75 rem', async () => {
    await i18n.changeLanguage('it');
    await apri();
    fireEvent.click(screen.getByText('Plank'));
    // L'etichetta di un campo è larga al più quanto il campo, poi si taglia con l'ellissi. «Ripetizioni» è larga 73 px: con la base di
    // 3,75 rem (60 px) a 320 px i tre campi stavano in fila a 61 px e l'etichetta si tagliava. Con 76 px tre campi e i due spazi da 12 px
    // chiedono 252 px: a 320 px (208 px utili) vanno a capo, a 390 px (278 px) restano in fila e uguali a prima. A 200% vale 3,75 rem
    // (120 px, il massimo dei due)
    for (const label of ['Serie', 'Ripetizioni', 'Recupero (s)']) {
      const field = screen.getByLabelText(label).closest('.MuiFormControl-root');
      expect(ownRulesOf(field)).toContain('flex:1 1 max(3.75rem, 76px)');
      expect(ownRulesOf(field)).not.toContain('flex:1 1 3.75rem');
    }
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
