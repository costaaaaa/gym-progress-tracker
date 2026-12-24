// Riordinare gli esercizi di un giorno dalla pagina (/schede/:id): le frecce su e giù di ogni esercizio con «Modifica» acceso
// (reorder_exercise.php), il fuoco dopo lo spostamento, le frecce spente che restano nel giro della tastiera, i tocchi veloci
// (anche mescolati con quelli dei giorni: uno spostamento alla volta in tutta la pagina), i rifiuti. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PlanPage from './PlanPage';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json } from '../../test/dom';
import { plannedSets, times } from '../../test/plannedSets';
import { unnamedControls } from '../../test/accessibleNames';

const FREE = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 2, days_per_plan: 4, personal_exercises: 10 }, features: [] };
const ex = (id, name) => ({ id, exercise_name: name, muscle_group: 'petto', planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })), rest: 90, notes: '' });
const day = (id, exercises, name = `Giorno ${id}`) => ({ id, name, exercises });
const plan = (days, over = {}) => ({ id: 1, name: 'Scheda 1', description: '', is_active: 1, days, read_only: false, read_only_reason: null, ...over });
// Un giorno con tre esercizi: Panca (id 1), Croci (id 2), Rematore (id 3)
const [PANCA, CROCI, REMATORE] = [ex(1, 'Panca'), ex(2, 'Croci'), ex(3, 'Rematore')];
const one = () => plan([day(11, [PANCA, CROCI, REMATORE])]);

let handlers;
const calls = (part) => fetch.mock.calls.filter(([url]) => String(url).includes(part));
const mount = async (records) => {
  handlers = {};
  vi.stubGlobal('fetch', vi.fn((url) => {
    const key = Object.keys(handlers).find((k) => String(url).includes(k));
    if (key) return Promise.resolve(handlers[key]());
    if (String(url).includes('user/read.php')) return Promise.resolve(json(FREE));
    return Promise.resolve(json({ records }));
  }));
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={['/schede/1']}>
        <Routes><Route path="/schede/:id" element={<PlanPage />} /></Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  await waitFor(() => expect(calls('user/read.php')).toHaveLength(1));
  await act(async () => {});
};
const startEdit = () => fireEvent.click(screen.getByRole('button', { name: 'Modifica' }));
const up = (name) => screen.getByRole('button', { name: `Sposta su ${name}` });
const down = (name) => screen.getByRole('button', { name: `Sposta giù ${name}` });
const dayUp = (name) => screen.getByRole('button', { name: `Sposta il giorno ${name} su` });
const dayDown = (name) => screen.getByRole('button', { name: `Sposta il giorno ${name} giù` });
// I nomi degli esercizi di un giorno, nell'ordine in cui stanno a schermo
const order = (dayName = 'Giorno 11') => {
  const card = screen.getByRole('heading', { level: 2, name: new RegExp(dayName) }).closest('.MuiCard-root');
  return [...card.querySelectorAll('li > div > p:first-child')].map((p) => p.textContent);
};
const moves = () => calls('reorder_exercise.php').map(([, init]) => JSON.parse(init.body));
// Dopo lo spostamento la pagina rilegge le schede: questo è l'ordine che il server restituisce
const reread = (days) => { handlers['read_plans.php'] = () => json({ records: [plan(days)] }); };
const ok = () => json({ success: true, message: 'Ordine aggiornato.' });

beforeEach(() => localStorage.setItem('themeMode', 'light'));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('le frecce degli esercizi: spente ma raggiungibili', () => {
  it('il primo esercizio non va su e l\'ultimo non va giù: aria-disabled, non disabled, ancora nel giro della tastiera', async () => {
    await mount([one()]);
    startEdit();
    for (const off of [up('Panca'), down('Rematore')]) {
      expect(off.getAttribute('aria-disabled')).toBe('true');
      expect(off.disabled).toBe(false);
      expect(off.tabIndex).toBe(0);
    }
    for (const on of [down('Panca'), up('Croci'), down('Croci'), up('Rematore')]) {
      expect(on.hasAttribute('aria-disabled')).toBe(false);
    }
  });

  it('un tocco su una freccia spenta non manda nessuna richiesta', async () => {
    await mount([one()]);
    startEdit();
    fireEvent.click(up('Panca'));
    fireEvent.click(down('Rematore'));
    await act(async () => {});
    expect(calls('reorder_exercise.php')).toHaveLength(0);
  });

  it('con un esercizio solo le due frecce sono spente', async () => {
    await mount([plan([day(11, [PANCA])])]);
    startEdit();
    expect(up('Panca').getAttribute('aria-disabled')).toBe('true');
    expect(down('Panca').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(down('Panca'));
    await act(async () => {});
    expect(calls('reorder_exercise.php')).toHaveLength(0);
  });

  it('i quattro comandi dell\'esercizio stanno nello stesso gruppo, nell\'ordine: su, giù, modifica, elimina; nessuno resta senza nome', async () => {
    await mount([one()]);
    startEdit();
    const group = up('Croci').parentElement.parentElement;
    expect([...group.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Sposta su Croci', 'Sposta giù Croci', 'Modifica esercizio Croci', 'Elimina esercizio Croci',
    ]);
    expect(getComputedStyle(group).flexShrink).toBe('0');
    expect(down('Croci').parentElement).toBe(up('Croci').parentElement);
    expect(unnamedControls()).toEqual([]);
  });
});

describe('spostare un esercizio: il fuoco', () => {
  // Il fuoco sta sulla freccia toccata; dopo lo spostamento deve stare sulla stessa freccia dello stesso esercizio, che ora è
  // altrove. Il browser può perdere il fuoco quando React sposta il nodo: qui lo si toglie a mano prima della risposta, così il
  // test cade se il codice non lo rimette. `days` è l'ordine che il server restituisce nella rilettura.
  const tapped = async (button, days) => {
    let release;
    handlers['reorder_exercise.php'] = () => new Promise((resolve) => { release = () => resolve(ok()); });
    reread(days);
    act(() => button.focus());
    fireEvent.click(button);
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    act(() => button.blur());
    expect(document.activeElement).toBe(document.body);
    await act(async () => { release(); });
    await screen.findByRole('alert');
  };

  it('l\'esercizio scende a metà: il fuoco resta sulla sua freccia «giù»', async () => {
    await mount([one()]);
    startEdit();
    await tapped(down('Panca'), [day(11, [CROCI, PANCA, REMATORE])]);
    await waitFor(() => expect(order()).toEqual(['Croci', 'Panca', 'Rematore']));
    await waitFor(() => expect(document.activeElement).toBe(down('Panca')));
    expect(moves()).toEqual([{ day_id: 11, exercise_id: 1, direction: 'down' }]);
  });

  it('l\'esercizio sale a metà: il fuoco resta sulla sua freccia «su»', async () => {
    await mount([one()]);
    startEdit();
    await tapped(up('Rematore'), [day(11, [PANCA, REMATORE, CROCI])]);
    await waitFor(() => expect(order()).toEqual(['Panca', 'Rematore', 'Croci']));
    await waitFor(() => expect(document.activeElement).toBe(up('Rematore')));
  });

  it('l\'esercizio diventa l\'ultimo e «giù» si spegne: il fuoco va sulla sua freccia «su»', async () => {
    await mount([one()]);
    startEdit();
    await tapped(down('Croci'), [day(11, [PANCA, REMATORE, CROCI])]);
    await waitFor(() => expect(down('Croci').getAttribute('aria-disabled')).toBe('true'));
    await waitFor(() => expect(document.activeElement).toBe(up('Croci')));
  });

  it('l\'esercizio diventa il primo e «su» si spegne: il fuoco va sulla sua freccia «giù»', async () => {
    await mount([one()]);
    startEdit();
    await tapped(up('Croci'), [day(11, [CROCI, PANCA, REMATORE])]);
    await waitFor(() => expect(up('Croci').getAttribute('aria-disabled')).toBe('true'));
    await waitFor(() => expect(document.activeElement).toBe(down('Croci')));
  });

  it('il fuoco non passa a un altro esercizio dello stesso nome in un altro giorno', async () => {
    await mount([plan([day(11, [PANCA, CROCI]), day(12, [ex(21, 'Panca'), ex(22, 'Croci')])])]);
    startEdit();
    const [first] = screen.getAllByRole('button', { name: 'Sposta giù Panca' });
    let release;
    handlers['reorder_exercise.php'] = () => new Promise((resolve) => { release = () => resolve(ok()); });
    reread([day(11, [CROCI, PANCA]), day(12, [ex(21, 'Panca'), ex(22, 'Croci')])]);
    act(() => first.focus());
    fireEvent.click(first);
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    act(() => first.blur());
    await act(async () => { release(); });
    await waitFor(() => expect(order('Giorno 11')).toEqual(['Croci', 'Panca']));
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Sposta su Panca' })[0]));
    expect(order('Giorno 12')).toEqual(['Panca', 'Croci']);
  });

  // Il fuoco si toglie a mano prima della risposta (come farebbe il browser spostando il nodo): se dopo un rifiuto tornasse
  // sulla freccia, lo avrebbe rimesso il codice anche senza uno spostamento riuscito.
  const failed = async (button, fail) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount([one()]);
    startEdit();
    let settle;
    handlers['reorder_exercise.php'] = () => new Promise((resolve, reject) => { settle = { resolve, reject }; });
    const tapped = button();
    act(() => tapped.focus());
    fireEvent.click(tapped);
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    act(() => tapped.blur());
    expect(document.activeElement).toBe(document.body);
    await act(async () => { fail(settle); });
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    await act(async () => {});
    return tapped;
  };

  it('un rifiuto del server non rimette il fuoco sulla freccia', async () => {
    const tapped = await failed(() => down('Croci'), (settle) => settle.resolve(json({ success: false, message: 'Esercizio non trovato.' }, 404)));
    expect(screen.getByText('Esercizio non trovato.')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    expect(tapped.hasAttribute('aria-busy')).toBe(false);
    expect(order()).toEqual(['Panca', 'Croci', 'Rematore']);
  });

  it('con la rete assente il fuoco non torna sulla freccia e un nuovo tocco parte', async () => {
    const tapped = await failed(() => up('Croci'), (settle) => settle.reject(new TypeError('Failed to fetch')));
    expect(screen.getByText('Connessione non riuscita. Riprova.')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    expect(tapped.hasAttribute('aria-busy')).toBe(false);
    handlers['reorder_exercise.php'] = () => new Promise(() => {});
    fireEvent.click(up('Croci'));
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(2));
  });
});

// Il fuoco si rimette solo se si è perso o è ancora sulla freccia toccata: se nel frattempo l'utente l'ha portato altrove
// (un campo, un altro comando, l'altra freccia dello stesso esercizio) la rilettura che arriva dopo non lo tocca.
describe('spostare un esercizio: il fuoco portato altrove durante la richiesta non si tocca', () => {
  // Tocco su «Sposta giù Panca», la POST riesce e la rilettura resta in sospeso; `elsewhere` porta il fuoco altrove; poi la
  // rilettura arriva con Croci, Panca, Rematore. Ritorna quando l'ordine a schermo è cambiato e gli effetti sono girati.
  const withFocusMovedDuringReread = async (elsewhere) => {
    await mount([one()]);
    handlers['reorder_exercise.php'] = ok;
    let finish;
    handlers['read_plans.php'] = () => new Promise((resolve) => { finish = () => resolve(json({ records: [plan([day(11, [CROCI, PANCA, REMATORE])])] })); });
    startEdit();
    act(() => down('Panca').focus());
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(calls('read_plans.php')).toHaveLength(2));
    await elsewhere();
    const after = document.activeElement;
    await act(async () => { finish(); });
    // Con una finestra aperta la pagina è nascosta ai ruoli: l'ordine si legge dal DOM
    await waitFor(() => expect([...document.querySelectorAll('.MuiCard-root li > div > p:first-child')].map((p) => p.textContent)).toEqual(['Croci', 'Panca', 'Rematore']));
    await act(async () => {});
    return after;
  };

  it('con una finestra aperta e il fuoco nel suo campo, il campo lo tiene', async () => {
    const field = await withFocusMovedDuringReread(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rinomina Giorno 11' }));
      const dialog = await screen.findByRole('dialog');
      await act(async () => {});
      const input = within(dialog).getByRole('textbox');
      expect(document.activeElement).toBe(input);
    });
    expect(document.activeElement).toBe(field);
    expect(document.activeElement.tagName).toBe('INPUT');
  });

  it('con il fuoco su un altro comando («Modifica esercizio Rematore») resta lì', async () => {
    const other = await withFocusMovedDuringReread(async () => { act(() => screen.getByRole('button', { name: 'Modifica esercizio Rematore' }).focus()); });
    expect(other.getAttribute('aria-label')).toBe('Modifica esercizio Rematore');
    expect(document.activeElement).toBe(other);
  });

  it('con il fuoco sull\'altra freccia dello stesso esercizio resta lì', async () => {
    // Panca va giù e a schermo è seconda: tutte e due le frecce sono accese; il fuoco, portato su «su» durante la richiesta, non torna su «giù»
    const other = await withFocusMovedDuringReread(async () => { act(() => up('Panca').focus()); });
    expect(other.getAttribute('aria-label')).toBe('Sposta su Panca');
    expect(document.activeElement).toBe(other);
  });

  // Senza togliere il fuoco a mano: resta sulla freccia toccata, che a schermo si spegne; allora va sull'altra
  it.each([
    ['«giù» di Croci', () => down('Croci'), [PANCA, REMATORE, CROCI], ['Panca', 'Rematore', 'Croci'], () => up('Croci')],
    ['«su» di Croci', () => up('Croci'), [CROCI, PANCA, REMATORE], ['Croci', 'Panca', 'Rematore'], () => down('Croci')],
  ])('con il fuoco ancora sulla freccia toccata (%s) che si spegne, il fuoco passa all\'altra', async (_name, tap, serverOrder, names, expected) => {
    await mount([one()]);
    startEdit();
    handlers['reorder_exercise.php'] = ok;
    reread([day(11, serverOrder)]);
    const button = tap();
    act(() => button.focus());
    fireEvent.click(button);
    await screen.findByRole('alert');
    await waitFor(() => expect(order()).toEqual(names));
    await act(async () => {});
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(expected());
  });
});

describe('tocchi veloci: uno spostamento alla volta in tutta la pagina', () => {
  // Una scheda con due giorni e due esercizi per giorno. Gli id coincidono di proposito: il giorno 7 e l'esercizio 7
  const twoDays = () => plan([day(7, [ex(7, 'Panca'), ex(8, 'Croci')], 'Spinte'), day(8, [ex(9, 'Squat'), ex(10, 'Affondi')], 'Gambe')]);
  const hold = (name) => {
    const gate = {};
    handlers[name] = () => new Promise((resolve) => { gate.release = (answer) => resolve(answer); });
    return gate;
  };

  it('durante lo spostamento di un esercizio gli altri tocchi sulle frecce degli esercizi si ignorano: una sola POST', async () => {
    await mount([one()]);
    const gate = hold('reorder_exercise.php');
    startEdit();
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    fireEvent.click(down('Panca'));
    fireEvent.click(up('Rematore'));
    fireEvent.click(down('Croci'));
    await act(async () => {});
    expect(calls('reorder_exercise.php')).toHaveLength(1);
    reread([day(11, [CROCI, PANCA, REMATORE])]);
    await act(async () => { gate.release(ok()); });
    await waitFor(() => expect(order()).toEqual(['Croci', 'Panca', 'Rematore']));
    expect(calls('reorder_exercise.php')).toHaveLength(1);
  });

  it('la guardia resta fino alla fine della rilettura: il tocco durante la rilettura è ignorato', async () => {
    await mount([one()]);
    let finish;
    handlers['reorder_exercise.php'] = ok;
    handlers['read_plans.php'] = () => new Promise((resolve) => { finish = () => resolve(json({ records: [plan([day(11, [CROCI, PANCA, REMATORE])])] })); });
    startEdit();
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(calls('read_plans.php')).toHaveLength(2));
    fireEvent.click(down('Croci'));
    await act(async () => {});
    expect(calls('reorder_exercise.php')).toHaveLength(1);
    await act(async () => { finish(); });
    await waitFor(() => expect(order()).toEqual(['Croci', 'Panca', 'Rematore']));
    fireEvent.click(down('Croci'));
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(2));
  });

  it('durante lo spostamento di un esercizio un tocco su una freccia di giorno è ignorato', async () => {
    await mount([twoDays()]);
    const gate = hold('reorder_exercise.php');
    startEdit();
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    fireEvent.click(dayDown('Spinte'));
    fireEvent.click(dayUp('Gambe'));
    await act(async () => {});
    expect(calls('reorder_day.php')).toHaveLength(0);
    await act(async () => { gate.release(ok()); });
    await waitFor(() => expect(calls('read_plans.php')).toHaveLength(2));
  });

  it('durante lo spostamento di un giorno un tocco su una freccia di esercizio è ignorato', async () => {
    await mount([twoDays()]);
    const gate = hold('reorder_day.php');
    handlers['read_plans.php'] = () => new Promise(() => {});
    startEdit();
    fireEvent.click(dayDown('Spinte'));
    await waitFor(() => expect(calls('reorder_day.php')).toHaveLength(1));
    fireEvent.click(down('Panca'));
    fireEvent.click(up('Affondi'));
    await act(async () => {});
    expect(calls('reorder_exercise.php')).toHaveLength(0);
    await act(async () => {
      gate.release(json({ success: true, message: 'Ordine dei giorni aggiornato.', days: [{ id: 8, name: 'Gambe', day_order: 1 }, { id: 7, name: 'Spinte', day_order: 2 }] }));
    });
    await screen.findByRole('alert');
    expect(calls('reorder_day.php')).toHaveLength(1);
  });

  it('aria-busy sta solo sulla freccia toccata: con un esercizio e un giorno dello stesso id, il giorno non lo prende', async () => {
    await mount([twoDays()]);
    const gate = hold('reorder_exercise.php');
    startEdit();
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(down('Panca').getAttribute('aria-busy')).toBe('true'));
    for (const other of [up('Panca'), up('Croci'), down('Croci'), up('Squat'), dayUp('Spinte'), dayDown('Spinte'), dayUp('Gambe'), dayDown('Gambe')]) {
      expect(other.hasAttribute('aria-busy')).toBe(false);
    }
    for (const button of screen.getAllByRole('button', { name: /^Sposta/ })) expect(button.disabled).toBe(false);
    reread([day(7, [ex(8, 'Croci'), ex(7, 'Panca')], 'Spinte'), day(8, [ex(9, 'Squat'), ex(10, 'Affondi')], 'Gambe')]);
    await act(async () => { gate.release(ok()); });
    await waitFor(() => expect(down('Panca').hasAttribute('aria-busy')).toBe(false));
  });

  it('aria-busy di un giorno non finisce sull\'esercizio che ha lo stesso id', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount([twoDays()]);
    const gate = hold('reorder_day.php');
    handlers['read_plans.php'] = () => new Promise(() => {});
    startEdit();
    fireEvent.click(dayDown('Spinte'));
    await waitFor(() => expect(dayDown('Spinte').getAttribute('aria-busy')).toBe('true'));
    expect(down('Panca').hasAttribute('aria-busy')).toBe(false);
    expect(up('Panca').hasAttribute('aria-busy')).toBe(false);
    await act(async () => { gate.release(json({ success: false, message: 'Giorno non trovato.' }, 404)); });
  });

  it('un tocco ignorato non toglie aria-busy alla freccia della richiesta in corso', async () => {
    await mount([one()]);
    const gate = hold('reorder_exercise.php');
    startEdit();
    fireEvent.click(down('Croci'));
    await waitFor(() => expect(down('Croci').getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(down('Croci'));
    fireEvent.click(up('Croci'));
    await act(async () => {});
    expect(down('Croci').getAttribute('aria-busy')).toBe('true');
    expect(up('Croci').hasAttribute('aria-busy')).toBe(false);
    expect(calls('reorder_exercise.php')).toHaveLength(1);
    reread([day(11, [PANCA, REMATORE, CROCI])]);
    await act(async () => { gate.release(ok()); });
    await waitFor(() => expect(down('Croci').hasAttribute('aria-busy')).toBe(false));
  });

  it('dopo un rifiuto si può riprovare', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount([one()]);
    handlers['reorder_exercise.php'] = () => json({ success: false, message: 'Impossibile spostare l\'esercizio.' }, 503);
    startEdit();
    fireEvent.click(down('Panca'));
    await screen.findByText('Impossibile spostare l\'esercizio.');
    handlers['reorder_exercise.php'] = ok;
    reread([day(11, [CROCI, PANCA, REMATORE])]);
    fireEvent.click(down('Panca'));
    await waitFor(() => expect(order()).toEqual(['Croci', 'Panca', 'Rematore']));
    expect(calls('reorder_exercise.php')).toHaveLength(2);
  });
});
