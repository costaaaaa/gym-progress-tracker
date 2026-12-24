// Riordinare i giorni di una scheda dalla pagina (/schede/:id): le frecce su e giù di ogni giorno con «Modifica» acceso,
// ogni tocco salva (reorder_day.php), i tocchi veloci, il fuoco dopo lo spostamento, gli errori. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PlanPage from './PlanPage';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json, notJson } from '../../test/dom';
import { plannedSets, times } from '../../test/plannedSets';
import { unnamedControls } from '../../test/accessibleNames';
import i18n from '../../i18n';

const FREE = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 2, days_per_plan: 4, personal_exercises: 10 }, features: [] };
const ex = (id, name) => ({ id, exercise_name: name, muscle_group: 'petto', planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })), rest: 90, notes: '' });
const day = (id, name = `Giorno ${id}`) => ({ id, name, exercises: [ex(id * 10, `Esercizio ${id}`)] });
const plan = (days, over = {}) => ({ id: 1, name: 'Scheda 1', description: '', is_active: 1, days, read_only: false, read_only_reason: null, ...over });
const three = () => plan([day(101), day(102), day(103)]);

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
const up = (name) => screen.getByRole('button', { name: `Sposta il giorno ${name} su` });
const down = (name) => screen.getByRole('button', { name: `Sposta il giorno ${name} giù` });
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const moves = () => calls('reorder_day.php').map(([, init]) => JSON.parse(init.body));
// La risposta di reorder_day.php: i giorni nell'ordine dato (di id)
const moved = (...ids) => () => json({ success: true, message: 'Ordine dei giorni aggiornato.', days: ids.map((id, i) => ({ id, name: `Giorno ${id}`, day_order: i + 1 })) });
// La rilettura non arriva mai: a schermo resta quello che ha detto la risposta
const holdReread = () => { handlers['read_plans.php'] = () => new Promise(() => {}); };

beforeEach(() => localStorage.setItem('themeMode', 'light'));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('le frecce dei giorni', () => {
  it('fuori da «Modifica» non ci sono, e il titolo del giorno sta direttamente nel riquadro', async () => {
    await mount([three()]);
    expect(screen.queryAllByRole('button', { name: /^Sposta il giorno/ })).toHaveLength(0);
    for (const h of screen.getAllByRole('heading', { level: 2 })) expect(h.parentElement.classList.contains('MuiCard-root')).toBe(true);
  });

  it('con «Modifica» acceso ogni giorno ha «Sposta il giorno {nome} su» e «giù», nel riquadro accanto al suo titolo, con le stesse icone degli esercizi', async () => {
    await mount([three()]);
    startEdit();
    expect(screen.getAllByRole('button', { name: /^Sposta il giorno .* su$/ })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /^Sposta il giorno .* giù$/ })).toHaveLength(3);
    for (const name of ['Giorno 101', 'Giorno 102', 'Giorno 103']) {
      const heading = screen.getByRole('heading', { level: 2, name: new RegExp(name) });
      expect(heading.parentElement.contains(up(name))).toBe(true);
      expect(heading.parentElement.contains(down(name))).toBe(true);
      expect(up(name).querySelector('[data-testid="ArrowUpwardIcon"]')).toBeTruthy();
      expect(down(name).querySelector('[data-testid="ArrowDownwardIcon"]')).toBeTruthy();
    }
  });

  it('i nomi di giorno e di esercizio non si confondono, e nessun controllo resta senza nome', async () => {
    await mount([plan([day(101, 'Panca'), { ...day(102, 'Gambe'), exercises: [ex(1020, 'Panca')] }])]);
    startEdit();
    expect(screen.getAllByRole('button', { name: 'Sposta su Panca' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Sposta il giorno Panca su' })).toHaveLength(1);
    expect(unnamedControls()).toEqual([]);
  });

  it('spento «Modifica» le frecce spariscono', async () => {
    await mount([three()]);
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Fatto' }));
    expect(screen.queryAllByRole('button', { name: /^Sposta il giorno/ })).toHaveLength(0);
  });

  it.each(['plans_over_limit', 'days_over_limit'])('con la scheda in sola lettura (%s) non ci sono nemmeno in «Modifica»', async (reason) => {
    await mount([plan([day(101), day(102)], { read_only: true, read_only_reason: reason })]);
    startEdit();
    expect(screen.queryAllByRole('button', { name: /^Sposta il giorno/ })).toHaveLength(0);
  });

  it('ogni freccia è un bersaglio di almeno 44 × 44 px', async () => {
    await mount([three()]);
    startEdit();
    for (const button of [up('Giorno 102'), down('Giorno 102')]) {
      const style = getComputedStyle(button);
      expect(parseFloat(style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  });

  it('il primo giorno non va su e l\'ultimo non va giù: frecce spente con aria-disabled, ma ancora nel giro della tastiera', async () => {
    await mount([three()]);
    startEdit();
    for (const off of [up('Giorno 101'), down('Giorno 103')]) {
      expect(off.getAttribute('aria-disabled')).toBe('true');
      expect(off.disabled).toBe(false);
      expect(off.tabIndex).toBe(0);
    }
    for (const on of [down('Giorno 101'), up('Giorno 102'), down('Giorno 102'), up('Giorno 103')]) {
      expect(on.hasAttribute('aria-disabled')).toBe(false);
    }
  });

  it('un tocco su una freccia spenta non manda nessuna richiesta', async () => {
    await mount([three()]);
    startEdit();
    fireEvent.click(up('Giorno 101'));
    fireEvent.click(down('Giorno 103'));
    await act(async () => {});
    expect(calls('reorder_day.php')).toHaveLength(0);
  });

  it('con un giorno solo le due frecce sono spente, come per un esercizio solo', async () => {
    await mount([plan([day(101)])]);
    startEdit();
    expect(up('Giorno 101').getAttribute('aria-disabled')).toBe('true');
    expect(down('Giorno 101').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(down('Giorno 101'));
    await act(async () => {});
    expect(calls('reorder_day.php')).toHaveLength(0);
  });

  it('un nome lungo va a capo senza spingere le frecce fuori dal riquadro: i comandi non si restringono, il titolo sì', async () => {
    await mount([plan([day(101, 'Un giorno con un nome molto lungo che deve andare a capo e Supercalifragilistichespiralidoso'), day(102)])]);
    startEdit();
    const name = 'Un giorno con un nome molto lungo che deve andare a capo e Supercalifragilistichespiralidoso';
    const controls = up(name).parentElement;
    expect(controls).toBe(down(name).parentElement);
    expect(getComputedStyle(controls).flexShrink).toBe('0');
    const heading = screen.getByRole('heading', { level: 2, name: new RegExp('Un giorno con') });
    expect(getComputedStyle(heading).minWidth).toBe('0px');
    expect(getComputedStyle(heading.parentElement).display).toBe('flex');
  });
});

describe('spostare un giorno', () => {
  it('un tocco su «giù» manda una sola POST con { day_id, direction }, il giorno scende subito dalla risposta e avvisa, anche se la rilettura non arriva', async () => {
    await mount([three()]);
    handlers['reorder_day.php'] = moved(102, 101, 103);
    holdReread();
    startEdit();
    fireEvent.click(down('Giorno 101'));
    expect((await screen.findByRole('alert')).textContent).toContain('Ordine dei giorni aggiornato.');
    expect(moves()).toEqual([{ day_id: 101, direction: 'down' }]);
    expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']);
  });

  it('un tocco su «su» sposta il giorno in su', async () => {
    await mount([three()]);
    handlers['reorder_day.php'] = moved(101, 103, 102);
    holdReread();
    startEdit();
    fireEvent.click(up('Giorno 103'));
    await waitFor(() => expect(titles()).toEqual(['Giorno 101', 'Giorno 103', 'Giorno 102']));
    expect(moves()).toEqual([{ day_id: 103, direction: 'up' }]);
  });

  it('gli esercizi restano con il loro giorno', async () => {
    await mount([three()]);
    handlers['reorder_day.php'] = moved(102, 101, 103);
    holdReread();
    startEdit();
    fireEvent.click(down('Giorno 101'));
    await waitFor(() => expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']));
    const card = (name) => screen.getByRole('heading', { level: 2, name: new RegExp(name) }).closest('.MuiCard-root');
    expect(card('Giorno 101').textContent).toContain('Esercizio 101');
    expect(card('Giorno 101').textContent).not.toContain('Esercizio 102');
    expect(card('Giorno 102').textContent).toContain('Esercizio 102');
  });

  it('dopo lo spostamento le schede si rileggono e vale il loro ordine (anche con un giorno aggiunto altrove)', async () => {
    await mount([three()]);
    handlers['reorder_day.php'] = moved(102, 101, 103);
    handlers['read_plans.php'] = () => json({ records: [plan([day(102), day(104), day(101), day(103)])] });
    startEdit();
    fireEvent.click(down('Giorno 101'));
    await waitFor(() => expect(titles()).toEqual(['Giorno 102', 'Giorno 104', 'Giorno 101', 'Giorno 103']));
    expect(calls('read_plans.php')).toHaveLength(2);
  });

  describe('tocchi veloci', () => {
    it('mentre uno spostamento è in corso gli altri tocchi sulle frecce dei giorni della scheda si ignorano: una sola POST', async () => {
      await mount([three()]);
      let release;
      handlers['reorder_day.php'] = () => new Promise((resolve) => { release = () => resolve(moved(102, 101, 103)()); });
      holdReread();
      startEdit();
      fireEvent.click(down('Giorno 101'));
      await waitFor(() => expect(calls('reorder_day.php')).toHaveLength(1));
      fireEvent.click(down('Giorno 101'));
      fireEvent.click(up('Giorno 102'));
      fireEvent.click(down('Giorno 102'));
      await act(async () => {});
      expect(calls('reorder_day.php')).toHaveLength(1);
      await act(async () => { release(); });
      await waitFor(() => expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']));
      expect(calls('reorder_day.php')).toHaveLength(1);
    });

    it('durante la richiesta la freccia toccata ha aria-busy e nessuna è disabled (restano raggiungibili); a risposta data si può spostare di nuovo', async () => {
      await mount([three()]);
      let release;
      handlers['reorder_day.php'] = () => new Promise((resolve) => { release = () => resolve(moved(102, 101, 103)()); });
      holdReread();
      startEdit();
      fireEvent.click(down('Giorno 101'));
      await waitFor(() => expect(down('Giorno 101').getAttribute('aria-busy')).toBe('true'));
      expect(up('Giorno 102').hasAttribute('aria-busy')).toBe(false);
      for (const button of screen.getAllByRole('button', { name: /^Sposta il giorno/ })) expect(button.disabled).toBe(false);
      await act(async () => { release(); });
      await waitFor(() => expect(down('Giorno 101').hasAttribute('aria-busy')).toBe(false));
      handlers['reorder_day.php'] = moved(101, 102, 103);
      fireEvent.click(up('Giorno 101'));
      await waitFor(() => expect(calls('reorder_day.php')).toHaveLength(2));
      await waitFor(() => expect(titles()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 103']));
    });

    it('dopo un rifiuto si può riprovare', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([three()]);
      handlers['reorder_day.php'] = () => json({ success: false, message: 'Impossibile spostare il giorno. Riprova più tardi.' }, 503);
      startEdit();
      fireEvent.click(down('Giorno 101'));
      await screen.findByText('Impossibile spostare il giorno. Riprova più tardi.');
      handlers['reorder_day.php'] = moved(102, 101, 103);
      holdReread();
      fireEvent.click(down('Giorno 101'));
      await waitFor(() => expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']));
      expect(calls('reorder_day.php')).toHaveLength(2);
    });
  });

  describe('il fuoco resta sul giorno spostato', () => {
    // Il fuoco sta sulla freccia toccata; dopo lo spostamento deve stare sulla stessa freccia dello stesso giorno, che ora è altrove
    const tapped = async (button, answer) => {
      handlers['reorder_day.php'] = answer;
      holdReread();
      act(() => button.focus());
      fireEvent.click(button);
      await waitFor(() => expect(calls('reorder_day.php')).toHaveLength(1));
      await screen.findByRole('alert');
    };

    it('il giorno scende a metà: il fuoco resta sulla sua freccia «giù»', async () => {
      await mount([three()]);
      startEdit();
      await tapped(down('Giorno 101'), moved(102, 101, 103));
      expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']);
      expect(document.activeElement).toBe(down('Giorno 101'));
    });

    it('il giorno sale a metà: il fuoco resta sulla sua freccia «su»', async () => {
      await mount([three()]);
      startEdit();
      await tapped(up('Giorno 103'), moved(101, 103, 102));
      expect(titles()).toEqual(['Giorno 101', 'Giorno 103', 'Giorno 102']);
      expect(document.activeElement).toBe(up('Giorno 103'));
    });

    it('il giorno diventa l\'ultimo e «giù» si spegne: il fuoco va sulla sua freccia «su»', async () => {
      await mount([three()]);
      startEdit();
      await tapped(down('Giorno 102'), moved(101, 103, 102));
      expect(titles()).toEqual(['Giorno 101', 'Giorno 103', 'Giorno 102']);
      expect(down('Giorno 102').getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(up('Giorno 102'));
    });

    it('il giorno diventa il primo e «su» si spegne: il fuoco va sulla sua freccia «giù»', async () => {
      await mount([three()]);
      startEdit();
      await tapped(up('Giorno 102'), moved(102, 101, 103));
      expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']);
      expect(up('Giorno 102').getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(down('Giorno 102'));
    });

    it('con una rilettura che arriva dopo, il fuoco resta dov\'è', async () => {
      await mount([three()]);
      startEdit();
      handlers['reorder_day.php'] = moved(102, 101, 103);
      const button = down('Giorno 101');
      act(() => button.focus());
      fireEvent.click(button);
      await waitFor(() => expect(titles()).toEqual(['Giorno 102', 'Giorno 101', 'Giorno 103']));
      handlers['read_plans.php'] = () => json({ records: [plan([day(102), day(101), day(103)])] });
      await act(async () => {});
      await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
      expect(document.activeElement).toBe(down('Giorno 101'));
    });

    it('un rifiuto del server non sposta il fuoco', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([three()]);
      startEdit();
      handlers['reorder_day.php'] = () => json({ success: false, message: 'Giorno non trovato.' }, 404);
      act(() => down('Giorno 102').focus());
      fireEvent.click(down('Giorno 102'));
      await screen.findByText('Giorno non trovato.');
      expect(document.activeElement).toBe(down('Giorno 102'));
      expect(titles()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 103']);
    });
  });

  describe('errori: l\'ordine a schermo resta quello di prima', () => {
    beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

    it('rete assente: «Connessione non riuscita. Riprova.»', async () => {
      await mount([three()]);
      handlers['reorder_day.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      startEdit();
      fireEvent.click(down('Giorno 101'));
      expect(await screen.findByText('Connessione non riuscita. Riprova.')).toBeTruthy();
      expect(titles()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 103']);
      expect(calls('read_plans.php')).toHaveLength(1);
    });

    it.each([
      [404, 'Risorsa non trovata.'],
      [409, 'Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.'],
      [400, 'Direzione non valida. Usare "up" o "down".'],
    ])('%i: il testo del server', async (status, message) => {
      await mount([three()]);
      handlers['reorder_day.php'] = () => json({ success: false, message }, status);
      startEdit();
      fireEvent.click(down('Giorno 101'));
      expect(await screen.findByText(message)).toBeTruthy();
      expect(titles()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 103']);
      expect(calls('read_plans.php')).toHaveLength(1);
    });

    it('l\'endpoint non c\'è (immagine precedente con la pagina già aperta): «Il server non risponde. Riprova tra poco.»', async () => {
      await mount([three()]);
      handlers['reorder_day.php'] = () => notJson(404);
      startEdit();
      fireEvent.click(down('Giorno 101'));
      expect(await screen.findByText('Il server non risponde. Riprova tra poco.')).toBeTruthy();
      expect(titles()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 103']);
    });
  });

  describe('in inglese', () => {
    afterEach(() => i18n.changeLanguage('it'));

    it('i nomi delle frecce e l\'avviso sono tradotti', async () => {
      await i18n.changeLanguage('en');
      await mount([three()]);
      handlers['reorder_day.php'] = moved(102, 101, 103);
      holdReread();
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByRole('button', { name: 'Move day Giorno 101 down' }));
      expect((await screen.findByRole('alert')).textContent).toContain('Day order updated.');
      expect(screen.getByRole('button', { name: 'Move day Giorno 102 up' })).toBeTruthy();
    });
  });
});
