// Area admin con il testo al 200% (WCAG 1.4.4): i titoli e i filtri vanno a capo, i campi di ricerca mandano a capo il
// segnaposto e lasciano il pulsante sotto. A 100% la riga non cambia. jsdom non fa il layout: si controlla il CSS scritto;
// la prova vera è la misura in browser
import { baseRulesOf, containerRulesOf, ownRulesOf } from '../../test/containerCss';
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
  ])('«%s»: i pulsanti vanno a capo solo con la scheda stretta, a 100% non cambia nulla', async (_title, element) => {
    await mount(element);
    const group = document.querySelector('.MuiToggleButtonGroup-root');
    expect(baseRulesOf(group)).not.toMatch(/flex-wrap/);
    const rules = containerRulesOf(group);
    expect(rules.map((r) => r.query)).toEqual(['(max-width: 12.8rem)']);
    expect(rules[0].body).toMatch(/flex-wrap:wrap/);
  });
});

describe('ricerca', () => {
  it.each([
    ['Id o nome del gruppo', <AdminGroups />],
    ['Nome o email', <AdminTiers />],
  ])('«%s»: a 100% la riga è quella di sempre, con la scheda stretta il segnaposto va a capo e il pulsante scende', async (placeholder, element) => {
    await mount(element);
    const field = screen.getByPlaceholderText(placeholder);
    expect(field.tagName).toBe('TEXTAREA');
    const row = screen.getByRole('button', { name: 'Cerca' }).parentElement;
    // la riga e il pulsante restano come prima: il campo a tutta larghezza lo restringe, la larghezza del pulsante segue la riga
    expect(baseRulesOf(row)).not.toMatch(/flex-wrap/);
    expect(baseRulesOf(field.closest('.MuiTextField-root'))).toMatch(/width:100%/);
    expect(ownRulesOf(screen.getByRole('button', { name: 'Cerca' }))).not.toMatch(/flex:/);
    // la parola «Cerca» non si spezza: `main` ha overflow-wrap: anywhere, che ridurrebbe la larghezza minima del pulsante (a 200% 83 px in 64)
    const button = screen.getByRole('button', { name: 'Cerca' });
    expect(baseRulesOf(button)).toMatch(/overflow-wrap:normal/);
    expect(containerRulesOf(button).map((r) => r.query)).toEqual(['(max-width: 12rem)']);
    // MUI dà ai pulsanti `min-width: 64px`: con il testo grande la riga lo schiaccia sotto la parola (83 px in 64); in rem a 100% sono gli stessi 64 px
    expect(baseRulesOf(button)).toMatch(/min-width:4rem/);
    const rowRules = containerRulesOf(row);
    expect(rowRules.map((r) => r.query)).toEqual(['(max-width: 12rem)']);
    expect(rowRules[0].body).toMatch(/flex-wrap:wrap/);
    const fieldRules = containerRulesOf(field.closest('.MuiTextField-root'));
    expect(fieldRules.map((r) => r.query)).toEqual(['(max-width: 12rem)']);
    expect(fieldRules[0].body).toMatch(/flex:1 1 8rem/);
  });
});

// Gruppi e Livello utente hanno la stessa ricerca (campo e «Cerca»): lo stile è uno solo (ADMIN_SEARCH), non due copie
describe('ricerca · stile comune', () => {
  const searchOf = (placeholder) => {
    const field = screen.getByPlaceholderText(placeholder).closest('.MuiTextField-root');
    const button = screen.getByRole('button', { name: 'Cerca' });
    return { row: button.parentElement, field, button };
  };
  const rulesOf = (el) => ({ base: baseRulesOf(el), container: containerRulesOf(el).map((r) => `${r.query}{${r.body}}`) });

  it('Gruppi e Livello utente hanno la riga, il campo e il pulsante con le stesse regole', async () => {
    await mount(<AdminGroups />);
    const groups = searchOf('Id o nome del gruppo');
    const groupsRules = { row: rulesOf(groups.row), field: rulesOf(groups.field), button: rulesOf(groups.button) };
    document.body.innerHTML = '';
    await mount(<AdminTiers />);
    const tiers = searchOf('Nome o email');
    expect({ row: rulesOf(tiers.row), field: rulesOf(tiers.field), button: rulesOf(tiers.button) }).toEqual(groupsRules);
  });

  // Con la scheda stretta il campo ha due righe (il segnaposto va a capo): «Cerca» non si allunga quanto il campo, resta in alto.
  // Con il campo di una riga (100%) la riga è alta come il campo e il pulsante pure (44 px: minHeight), come su `main`
  it.each([
    ['Id o nome del gruppo', <AdminGroups />],
    ['Nome o email', <AdminTiers />],
  ])('«%s»: «Cerca» non si allunga quanto il campo a due righe', async (placeholder, element) => {
    await mount(element);
    const { button } = searchOf(placeholder);
    expect(baseRulesOf(button)).toMatch(/align-self:flex-start/);
    expect(baseRulesOf(button)).toMatch(/min-height:44px/);
  });
});

describe('motivo di una segnalazione', () => {
  it('va a capo anche sugli spazi finali: `break-spaces`, non `pre-wrap` (che li lascia sporgere dalla scheda)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({
      success: true,
      reports: [{ id: 1, group_id: 1, group_name: 'Palestra', target: 'member', target_label: 'atleta', reason: 'Offese   ripetute', status: 'open', created_at: '2026-12-01 10:00:00', reporter: 'x' }],
    }))));
    await mount(<AdminReports />);
    expect(baseRulesOf(await screen.findByText('Offese ripetute', { normalizer: (t) => t.replace(/\s+/g, ' ') }))).toMatch(/white-space:break-spaces/);
  });
});
