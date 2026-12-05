// Picker del Focus: l'attrezzo si legge nella lingua dell'utente, mai come slug grezzo ("corpo_libero").
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import i18n from '../i18n';
import FocusExercisePicker from './FocusExercisePicker';
import { json } from '../test/dom';

const CATALOG = [{ id: 20, name: 'Plank', muscle_group: 'addome', equipment: 'corpo_libero' }];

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
    expect(getComputedStyle(screen.getByRole('button', { name: 'Indietro' }).parentElement).flexWrap).toBe('wrap');
  });

  it('la ricerca è un campo che può andare a capo («Cerca un esercizio» non sta in una riga): Invio non aggiunge una riga', async () => {
    await i18n.changeLanguage('it');
    await apri();
    const search = screen.getByRole('textbox', { name: 'Cerca un esercizio' });
    expect(search.tagName).toBe('TEXTAREA');
    expect(fireEvent.keyDown(search, { key: 'Enter' })).toBe(false);
  });
});
