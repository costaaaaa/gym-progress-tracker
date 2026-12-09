// Area admin con il testo al 200% (WCAG 1.4.4): i titoli e i filtri vanno a capo, i campi di ricerca mandano a capo il
// segnaposto e lasciano il pulsante sotto. A 100% la riga non cambia. jsdom non fa il layout: si controlla il CSS scritto;
// la prova vera è la misura in browser
import { ownRulesOf } from '../../test/containerCss';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import AdminExercises from './AdminExercises';
import AdminReports from './AdminReports';
import AdminGroups from './AdminGroups';
import AdminTiers from './AdminTiers';
import AdminSignupCodes from './AdminSignupCodes';
import { json } from '../../test/dom';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({
    success: true, exercises: [], reports: [], codes: [], page: 1, pages: 1, per_page: 20, total: 0, muscle_groups: [], equipment: [],
  }))));
});
afterEach(() => vi.unstubAllGlobals());

const mount = async (element) => {
  render(<ThemeModeProvider>{element}</ThemeModeProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

describe.each([
  ['Esercizi', <AdminExercises />],
  ['Segnalazioni', <AdminReports />],
  ['Gruppi', <AdminGroups />],
  ['Livello utente', <AdminTiers />],
  ['Codici di registrazione', <AdminSignupCodes />],
])('sezione «%s»', (title, element) => {
  it('il titolo va a capo anche in mezzo a una parola', async () => {
    await mount(element);
    expect(getComputedStyle(screen.getByText(title)).overflowWrap).toBe('anywhere');
  });
});

describe('filtri di stato', () => {
  it.each([
    ['Esercizi', <AdminExercises />],
    ['Segnalazioni', <AdminReports />],
  ])('«%s»: i pulsanti vanno a capo invece di uscire dalla scheda', async (_title, element) => {
    await mount(element);
    expect(getComputedStyle(document.querySelector('.MuiToggleButtonGroup-root')).flexWrap).toBe('wrap');
  });
});

describe('ricerca', () => {
  it.each([
    ['Id o nome del gruppo', <AdminGroups />],
    ['Nome o email', <AdminTiers />],
  ])('«%s»: segnaposto che va a capo e pulsante che scende', async (placeholder, element) => {
    await mount(element);
    const field = screen.getByPlaceholderText(placeholder);
    expect(field.tagName).toBe('TEXTAREA');
    const row = screen.getByRole('button', { name: 'Cerca' }).parentElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    // a 100% il pulsante è largo 68 px come con il campo a tutta larghezza (che lo stringeva): la base è in rem e non cresce
    expect(ownRulesOf(screen.getByRole('button', { name: 'Cerca' }))).toMatch(/flex:0 1 4\.25rem/);
  });
});
