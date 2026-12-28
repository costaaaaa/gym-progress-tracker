// Pagina di una scheda (/schede/:id): lettura con «Inizia» per giorno, modifica dopo «Modifica», sola lettura, ritorni.
// Raccoglie i test che prima stavano sulla card espandibile della pagina Schede. La fetch è il confine.
// Colori del tema chiaro scritti a mano: text.secondary #6b6663, error #d50000.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import PlanPage from './PlanPage';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { json, notJson, colorOf, expectErrorInside, textsBelow16pxExceptActiveBadge, expectPageTitleBlock, expectTitleRowButton } from '../../test/dom';
import { plannedSets, times } from '../../test/plannedSets';
import { unnamedControls } from '../../test/accessibleNames';
import { mediaStyle } from '../../test/mediaStyle';
import i18n from '../../i18n';

const GREY = 'rgb(107, 102, 99)';
const RED = 'rgb(213, 0, 0)';

const FREE = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 2, days_per_plan: 4, personal_exercises: 10 }, features: [] };
const PRO = { success: true, email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, limits: { plans: 50, days_per_plan: 14, personal_exercises: 30 }, features: ['focus_session_edit'] };
const ex = (id, name, over = {}) => ({ id, exercise_name: name, muscle_group: 'petto', planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })), rest: 90, notes: '', ...over });
const day = (id, name = `Giorno ${id}`, exercises = [ex(id * 10, `Esercizio ${id}`)]) => ({ id, name, exercises });
const mk = (id, over = {}) => ({
  id, name: `Scheda ${id}`, description: '', is_active: id === 1 ? 1 : 0,
  days: [day(id * 100 + 1), day(id * 100 + 2)], read_only: false, read_only_reason: null, ...over,
});
const forza = {
  id: 1, name: 'Forza A', description: 'Base', is_active: 1, read_only: false, read_only_reason: null,
  days: [{
    id: 11, name: 'Giorno 1',
    exercises: [
      ex(101, 'Panca piana', { planned_sets: plannedSets(0, times(4, { min: 6, max: 8 })), rest: 120 }),
      ex(102, 'Croci ai cavi', { planned_sets: plannedSets(0, times(3, { min: 12, max: 12 })), rest: 60, notes: 'Piano lento' }),
    ],
  }],
};

const FocusProbe = () => <div data-testid="focus">{JSON.stringify(useLocation().state)}</div>;
// Lo stato di navigazione della pagina in corso: dopo l'ingresso deve tornare vuoto
const StateProbe = () => <div data-testid="stato">{JSON.stringify(useLocation().state)}</div>;
// Passa a un'altra scheda restando nella stessa PlanPage (come la cronologia del browser)
const GoToPlan2 = () => { const navigate = useNavigate(); return <button type="button" onClick={() => navigate('/schede/2')}>Vai alla scheda 2</button>; };

let handlers;
const calls = (part) => fetch.mock.calls.filter(([url]) => String(url).includes(part));
const mount = async (records, { user = FREE, path = '/schede/1', state, extra } = {}) => {
  handlers = {};
  vi.stubGlobal('fetch', vi.fn((url) => {
    const key = Object.keys(handlers).find((k) => String(url).includes(k));
    if (key) return Promise.resolve(handlers[key]());
    if (String(url).includes('user/read.php')) return Promise.resolve(json(user));
    return Promise.resolve(json({ records }));
  }));
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path="/schede" element={<div>ELENCO<StateProbe /></div>} />
          <Route path="/schede/:id" element={<><PlanPage /><StateProbe />{extra}</>} />
          <Route path="/focus" element={<FocusProbe />} />
        </Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  await waitFor(() => expect(calls('user/read.php')).toHaveLength(1));
  await act(async () => {});
};
const toggle = () => screen.getByRole('button', { name: /^(Modifica|Fatto)$/ });
const startEdit = () => fireEvent.click(screen.getByRole('button', { name: 'Modifica' }));

beforeEach(() => localStorage.setItem('themeMode', 'light'));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('lettura', () => {
  it('un solo h1 con il nome della scheda, i giorni come h2, la descrizione, il ritorno all\'elenco', async () => {
    await mount([mk(1, { description: 'Base' })]);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Scheda 1']);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Giorno 101', 'Giorno 102']);
    expect(screen.getByText('Base')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Schede' }).getAttribute('href')).toBe('/schede');
  });

  it('sopra la riga della freccia e del titolo la pagina non dà spazio (resta quello sotto); il titolo sta in un blocco alto 44 px', async () => {
    await mount([mk(1)]);
    const titolo = await screen.findByRole('heading', { level: 1 });
    const pagina = titolo.parentElement.parentElement;
    expect(parseFloat(getComputedStyle(pagina).paddingTop)).toBe(0);
    expect(getComputedStyle(pagina).paddingBottom).toBe('24px');
    expectPageTitleBlock(titolo);
    expectTitleRowButton(titolo, screen.getByRole('button', { name: 'Modifica' }));
  });

  it('mostra tutti gli esercizi del giorno, anche oltre i primi quattro, senza «Dettagli» né «+N altri»', async () => {
    const many = day(11, 'Push', ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => ex(20 + i, `Esercizio ${n}`)));
    await mount([mk(1, { days: [many] })]);
    for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) expect(screen.getByText(`Esercizio ${n}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Dettagli|Nascondi|altri|esercizi$/ })).toBeNull();
  });

  it('ogni esercizio ha la riga con serie e recupero, e le note', async () => {
    await mount([forza]);
    expect(screen.getByText('4 × 6-8 · recupero: 120s')).toBeTruthy();
    expect(screen.getByText('3 × 12 · recupero: 60s')).toBeTruthy();
    expect(screen.getByText('Note: Piano lento')).toBeTruthy();
  });

  it('il riepilogo mostra "N risc. +" solo per l\'esercizio con riscaldamento', async () => {
    await mount([{ ...forza, days: [{ ...forza.days[0], exercises: [
      ex(101, 'Panca piana', { planned_sets: plannedSets(2, times(4, { min: 6, max: 8 })), rest: 120 }), forza.days[0].exercises[1],
    ] }] }]);
    expect(screen.getByText('2 risc. + 4 × 6-8 · recupero: 120s')).toBeTruthy();
    expect(screen.getByText('3 × 12 · recupero: 60s')).toBeTruthy();
  });

  it('serie diverse e tecnica stanno nella stessa riga, la tecnica compare una volta sola', async () => {
    await mount([{ ...forza, days: [{ ...forza.days[0], exercises: [ex(101, 'Panca piana', {
      planned_sets: plannedSets(0, [{ min: 12, max: 12 }, { min: 10, max: 10 }, { min: 6, failure: true, technique: 'Rest Pause' }]), rest: 120,
    })] }] }]);
    expect(screen.getByText('1 × 12 + 1 × 10 + 1 × a cedimento (min. 6) · Rest pause sulla serie 3 · recupero: 120s')).toBeTruthy();
    expect(screen.getAllByText(/Rest pause/)).toHaveLength(1);
  });

  it('un giorno senza esercizi dice che non ce ne sono, e non ha «Inizia»', async () => {
    await mount([mk(1, { days: [day(11, 'Vuoto', []), day(12)] })]);
    expect(screen.getByText('Nessun esercizio aggiunto')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Inizia/ })).toHaveLength(1);
  });

  it('non ha nessun comando di modifica', async () => {
    await mount([forza]);
    for (const re of [/^Modifica esercizio/, /^Elimina esercizio/, /^Sposta su/, /^Sposta giù/, /^Elimina giorno/, /^Aggiungi esercizio/, /^Elimina scheda$/, /^Modifica nome e descrizione$/]) {
      expect(screen.queryByRole('button', { name: re })).toBeNull();
    }
  });

  it('«Modifica» è un pulsante a due stati e non è premuto', async () => {
    await mount([forza]);
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
  });

  it('i riquadri dei giorni sono tanti quanti i giorni, nell\'ordine del server', async () => {
    await mount([mk(1, { days: [day(11), day(12), day(13)] })]);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Giorno 11', 'Giorno 12', 'Giorno 13']);
  });
});

describe('aspetto della pagina', () => {
  it('«Rendi attiva» ha il bordo e nessun riempimento', async () => {
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    const style = getComputedStyle(screen.getByRole('button', { name: 'Rendi attiva' }));
    expect(style.borderTopStyle).toBe('solid');
    expect(parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
    // jsdom calcola lo sfondo: un pulsante pieno darebbe un rgb(...), «nessun riempimento» è vuoto o trasparente
    expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(style.backgroundColor);
  });

  it('la descrizione è in text.secondary', async () => {
    await mount([mk(1, { description: 'Base' })]);
    expect(colorOf(screen.getByText('Base'))).toBe(GREY);
  });

  it('nessun testo sotto i 16px, in lettura e in modifica, salvo la pillola "Attiva" (13px o più)', async () => {
    await mount([mk(1, { description: 'Base' })]);
    expect(textsBelow16pxExceptActiveBadge()).toEqual([]);
    startEdit();
    expect(textsBelow16pxExceptActiveBadge()).toEqual([]);
  });

  it('nessun testo sotto i 16px nemmeno su una scheda non attiva, con «Rendi attiva»', async () => {
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    expect(textsBelow16pxExceptActiveBadge()).toEqual([]);
  });
});

describe('scheda attiva e «Inizia»', () => {
  it('la scheda attiva ha l\'etichetta «Attiva» e non il pulsante «Rendi attiva»', async () => {
    await mount([mk(1)]);
    expect(screen.getByText('Attiva')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rendi attiva' })).toBeNull();
  });

  it('«Inizia» porta al Focus con il giorno proposto, per ogni giorno con esercizi', async () => {
    await mount([mk(1)]);
    expect(screen.getAllByRole('button', { name: /^Inizia/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Inizia Giorno 102' }));
    expect(JSON.parse((await screen.findByTestId('focus')).textContent)).toEqual({ suggestedDayId: 102 });
  });

  it('su una scheda non attiva non c\'è «Inizia» e c\'è «Rendi attiva», che chiama activate_plan.php', async () => {
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    expect(screen.queryByText('Attiva')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Inizia/ })).toBeNull();
    handlers['activate_plan.php'] = () => json({ success: true });
    fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
    await waitFor(() => expect(calls('activate_plan.php')).toHaveLength(1));
    expect(JSON.parse(calls('activate_plan.php')[0][1].body)).toEqual({ plan_id: 2 });
    expect((await screen.findByRole('alert')).textContent).toContain('Scheda attivata con successo');
    await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
  });

  it('un rifiuto del server su «Rendi attiva» si vede come errore', async () => {
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    handlers['activate_plan.php'] = () => json({ success: false, message: 'No' }, 409);
    fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No');
  });

  // «Rendi attiva» legge prima l'obiettivo settimanale: se la scheda lo cambia chiede conferma, altrimenti attiva subito
  describe('«Rendi attiva» e l\'obiettivo settimanale', () => {
    const four = mk(2, { days: [day(201), day(202), day(203), day(204)] });
    const RISE = 'L\'obiettivo settimanale passa da 3 a 4 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.';
    const activateCalls = () => calls('activate_plan.php');
    const open = async (goal, plan = four) => {
      await mount([plan, mk(1)], { path: '/schede/2' });
      handlers['user/read.php'] = goal;
      handlers['activate_plan.php'] = () => json({ success: true });
      fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
    };
    const withGoal = (goal, over = {}) => () => json({ weekly_goal: null, weekly_goal_default: goal, ...over });

    it('se l\'obiettivo cambia apre la conferma, senza attivare', async () => {
      await open(withGoal(3));
      const dialog = await screen.findByRole('dialog', { name: 'Obiettivo settimanale' });
      expect(within(dialog).getByText(RISE)).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Attiva' })).toBeTruthy();
      expect(activateCalls()).toHaveLength(0);
    });

    it('se l\'obiettivo scende dice «da questa settimana»', async () => {
      await open(withGoal(5));
      const dialog = await screen.findByRole('dialog', { name: 'Obiettivo settimanale' });
      expect(within(dialog).getByText('L\'obiettivo settimanale passa da 5 a 4 allenamenti, da questa settimana.')).toBeTruthy();
    });

    it('«Annulla» e la X chiudono senza attivare', async () => {
      await open(withGoal(3));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annulla' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(activateCalls()).toHaveLength(0);
    });

    it('«Attiva» attiva la scheda e il messaggio dice l\'obiettivo che vale ora', async () => {
      await open(withGoal(3));
      const dialog = await screen.findByRole('dialog');
      handlers['user/read.php'] = withGoal(4);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Attiva' }));
      await waitFor(() => expect(activateCalls()).toHaveLength(1));
      expect(JSON.parse(activateCalls()[0][1].body)).toEqual({ plan_id: 2 });
      expect(await screen.findByText('Scheda attivata. Obiettivo settimanale: 4 allenamenti.')).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('con la salita rimandata al lunedì il messaggio dice da quando vale', async () => {
      await open(withGoal(3));
      const dialog = await screen.findByRole('dialog');
      handlers['user/read.php'] = withGoal(3, { weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Attiva' }));
      expect(await screen.findByText('Scheda attivata. Obiettivo settimanale da lunedì 04/01: 4 allenamenti.')).toBeTruthy();
    });

    it.each([
      ['l\'obiettivo è già quello della scheda', withGoal(4)],
      ['la salita già rimandata porta a quello della scheda', withGoal(3, { weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } })],
      ['l\'obiettivo è scelto', () => json({ weekly_goal: 5, weekly_goal_default: 3 })],
      ['l\'utente non ha l\'obiettivo automatico (server vecchio)', () => json({ weekly_goal: null })],
    ])('%s: attiva subito, senza finestra, con il messaggio di sempre', async (_name, goal) => {
      await open(goal);
      await waitFor(() => expect(activateCalls()).toHaveLength(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(await screen.findByText('Scheda attivata con successo')).toBeTruthy();
    });

    it('se la lettura dell\'utente cade attiva subito, senza finestra e senza errori', async () => {
      await open(() => Promise.reject(new TypeError('Failed to fetch')));
      await waitFor(() => expect(activateCalls()).toHaveLength(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(await screen.findByText('Scheda attivata con successo')).toBeTruthy();
    });

    it('se il server rifiuta la finestra resta aperta e l\'errore si legge dentro', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open(withGoal(3));
      handlers['activate_plan.php'] = () => json({ success: false, message: 'Scheda non trovata.' }, 404);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Attiva' }));
      await expectErrorInside('Scheda non trovata.');
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByRole('button', { name: 'Attiva' }).disabled).toBe(false);
    });

    it('due tocchi veloci su «Rendi attiva» fanno una lettura e una sola richiesta', async () => {
      await mount([four, mk(1)], { path: '/schede/2' });
      handlers['user/read.php'] = withGoal(4);
      handlers['activate_plan.php'] = () => json({ success: true });
      const reads = calls('user/read.php').length;
      const button = screen.getByRole('button', { name: 'Rendi attiva' });
      fireEvent.click(button);
      fireEvent.click(button);
      await waitFor(() => expect(activateCalls()).toHaveLength(1));
      await act(async () => {});
      expect(activateCalls()).toHaveLength(1);
      expect(calls('user/read.php').length - reads).toBeLessThanOrEqual(2);
    });

    it('il pulsante è occupato mentre si legge l\'obiettivo', async () => {
      await mount([four, mk(1)], { path: '/schede/2' });
      let release;
      handlers['user/read.php'] = () => new Promise((resolve) => { release = () => resolve(withGoal(3)()); });
      fireEvent.click(screen.getByRole('button', { name: 'Rendi attiva' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Rendi attiva' }).getAttribute('aria-busy')).toBe('true'));
      await act(async () => { release(); });
      expect(await screen.findByRole('dialog')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Rendi attiva', hidden: true }).hasAttribute('aria-busy')).toBe(false);
    });

    it('in inglese la finestra e il messaggio sono tradotti', async () => {
      await i18n.changeLanguage('en');
      try {
        await mount([four, mk(1)], { path: '/schede/2' });
        handlers['user/read.php'] = withGoal(3);
        handlers['activate_plan.php'] = () => json({ success: true });
        fireEvent.click(screen.getByRole('button', { name: 'Make active' }));
        const dialog = await screen.findByRole('dialog', { name: 'Weekly goal' });
        expect(within(dialog).getByText('The weekly goal goes from 3 to 4 workouts. A change made from Wednesday to Sunday applies from the following Monday.')).toBeTruthy();
        handlers['user/read.php'] = withGoal(4);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Activate' }));
        expect(await screen.findByText('Plan activated. Weekly goal: 4 workouts.')).toBeTruthy();
      } finally {
        await i18n.changeLanguage('it');
      }
    });
  });
});

describe('allineamento in modifica', () => {
  it('le icone di un esercizio e i bottoni di solo testo partono dal bordo del testo, con aree da 44 px', async () => {
    await mount([mk(1)]);
    startEdit();
    // il gruppo dei quattro comandi: le due frecce stanno in un riquadro proprio (MoveControls) dentro di lui
    const icone = screen.getAllByRole('button', { name: /^Sposta su/ })[0].parentElement.parentElement;
    expect(getComputedStyle(icone).marginLeft).toBe('-12px');
    for (const nome of [/^Sposta su/, /^Sposta giù/, /^Modifica esercizio/, /^Elimina esercizio/]) {
      const style = getComputedStyle(screen.getAllByRole('button', { name: nome })[0]);
      expect([style.width, style.height]).toEqual(['44px', '44px']);
    }
    for (const nome of [/^Elimina giorno/, 'Elimina scheda']) {
      const bottone = screen.getAllByRole('button', { name: nome })[0];
      const rientro = getComputedStyle(bottone).paddingLeft;
      expect(parseFloat(rientro)).toBeGreaterThan(0);
      expect(parseFloat(getComputedStyle(bottone).minHeight)).toBeGreaterThanOrEqual(44);
      // il rientro interno è tolto solo dal lato in cui il testo è in asse col contenuto: a sinistra quando sta da solo sulla
      // riga (sotto sm), a destra quando sta accanto all'altro bottone (da sm); l'altro margine è a zero
      // («Elimina scheda» sta sulla pagina, non in una card: sotto md il margine è 16 px, vedi il test sotto)
      const sotto = mediaStyle(bottone, null);
      expect(sotto['margin-left']).toBe(`-${rientro}`);
      expect(parseFloat(sotto['margin-right'] ?? '0')).toBe(0);
      if (nome === 'Elimina scheda') continue;
      const da = mediaStyle(bottone, 600);
      expect(parseFloat(da['margin-left'])).toBe(0);
      expect(da['margin-right']).toBe(`-${rientro}`);
    }
  });

  it('«Elimina scheda» sta sulla pagina: sotto md il margine negativo non supera i 16 px di bordo della pagina (a 18 la pagina scorreva di 2 px)', async () => {
    await mount([mk(1)]);
    startEdit();
    const classes = [...screen.getByRole('button', { name: 'Elimina scheda' }).classList];
    const inMedia = (media) => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
      .filter((r) => r.media && r.media.mediaText.replace(/\s/g, '') === media)
      .flatMap((r) => [...r.cssRules]).filter((r) => classes.some((c) => r.selectorText === `.${c}`)).map((r) => r.cssText).join(' ');
    // sotto md (xs e sm: il bordo della pagina è a 16 px): il margine è 16 px; da md (32 px) resta quello intero, 18 px
    expect(inMedia('(max-width:899.95px)')).toContain('margin-left: -16px');
    expect(inMedia('(min-width:600px)and(max-width:899.95px)')).toContain('margin-right: -16px');
    expect(inMedia('(min-width:600px)')).toContain('margin-right: -18px');
  });

  it('«Aggiungi esercizio» è bordato, con il «+» davanti; «Elimina giorno» ed «Elimina scheda» restano testo rosso', async () => {
    await mount([mk(1)]);
    startEdit();
    const aggiungi = screen.getAllByRole('button', { name: 'Aggiungi esercizio' })[0];
    expect(getComputedStyle(aggiungi).borderTopStyle).toBe('solid');
    expect(aggiungi.querySelector('.MuiButton-startIcon svg[data-testid="AddIcon"]')).not.toBeNull();
    for (const nome of [/^Elimina giorno/, 'Elimina scheda']) {
      const style = getComputedStyle(screen.getAllByRole('button', { name: nome })[0]);
      expect(style.color).toBe(RED);
      expect(style.borderTopStyle).not.toBe('solid');
    }
  });
});

describe('arrivo dopo la creazione', () => {
  it('l\'avviso di scheda creata si vede una volta sola, e lo stato di navigazione si toglie', async () => {
    await mount([forza], { state: { edit: true, notice: 'Scheda creata con successo' } });
    expect((await screen.findByRole('alert')).textContent).toContain('Scheda creata con successo');
    await waitFor(() => expect(screen.getByTestId('stato').textContent).toBe('null'));
  });

  it('senza stato di arrivo (ricarica, tasto indietro) nessun avviso', async () => {
    await mount([forza]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('modifica', () => {
  it('«Modifica» diventa «Fatto» e viceversa, sullo stesso pulsante', async () => {
    await mount([forza]);
    const button = toggle();
    fireEvent.click(button);
    expect(toggle()).toBe(button);
    expect(button.textContent).toBe('Fatto');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(button.textContent).toBe('Modifica');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Modifica esercizio/ })).toBeNull();
  });

  it('entrando con state.edit la modifica è accesa e il fuoco è su «Fatto»', async () => {
    await mount([forza], { state: { edit: true } });
    expect(toggle().textContent).toBe('Fatto');
    expect(document.activeElement).toBe(toggle());
  });

  it('senza state.edit si entra in lettura e il fuoco non viene spostato', async () => {
    await mount([forza]);
    expect(toggle().textContent).toBe('Modifica');
    expect(document.activeElement).toBe(document.body);
  });

  it('mostra i comandi di ogni esercizio, del giorno e della scheda; «Inizia» e «Rendi attiva» spariscono', async () => {
    await mount([mk(1), mk(2)]);
    startEdit();
    expect(screen.getAllByRole('button', { name: /^Sposta su/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Sposta giù/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Modifica esercizio/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Elimina esercizio/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Aggiungi esercizio' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Elimina giorno/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Modifica nome e descrizione' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elimina scheda' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Inizia/ })).toBeNull();
  });

  it('«Rendi attiva» non si vede in modifica', async () => {
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    startEdit();
    expect(screen.queryByRole('button', { name: 'Rendi attiva' })).toBeNull();
  });

  it('l\'ingresso dopo la creazione (state.edit) parte già in modifica', async () => {
    await mount([forza], { state: { edit: true } });
    expect(toggle().textContent).toBe('Fatto');
    expect(screen.getAllByRole('button', { name: /^Modifica esercizio/ })).toHaveLength(2);
  });

  it('senza state.edit parte in lettura', async () => {
    await mount([forza], { state: {} });
    expect(toggle().textContent).toBe('Modifica');
  });

  it('un comando è un bersaglio di almeno 44 × 44 px', async () => {
    await mount([forza]);
    startEdit();
    for (const name of ['Sposta su Panca piana', 'Sposta giù Panca piana', 'Modifica esercizio Panca piana', 'Elimina esercizio Panca piana']) {
      const style = getComputedStyle(screen.getByRole('button', { name }));
      expect(parseFloat(style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(style.minHeight)).toBeGreaterThanOrEqual(44);
    }
  });

  it('Modifica ed Elimina di ogni esercizio sono grigi come le frecce, non rosso', async () => {
    await mount([forza]);
    startEdit();
    const buttons = [...screen.getAllByRole('button', { name: /^Modifica esercizio/ }), ...screen.getAllByRole('button', { name: /^Elimina esercizio/ })];
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(colorOf(button)).toBe(GREY);
  });

  it('nomi accessibili: ogni comando dice scheda, giorno o esercizio; nessun controllo senza nome', async () => {
    await mount([forza]);
    startEdit();
    for (const name of ['Panca piana', 'Croci ai cavi']) {
      for (const verb of ['Modifica esercizio', 'Elimina esercizio', 'Sposta su', 'Sposta giù']) {
        expect(screen.getByRole('button', { name: `${verb} ${name}` })).toBeTruthy();
      }
    }
    expect(unnamedControls()).toEqual([]);
  });

  it('le frecce: la prima non va su e l\'ultima non va giù (spente con aria-disabled, non disabled)', async () => {
    await mount([forza]);
    startEdit();
    for (const name of ['Sposta su Panca piana', 'Sposta giù Croci ai cavi']) {
      const off = screen.getByRole('button', { name });
      expect(off.getAttribute('aria-disabled')).toBe('true');
      expect(off.disabled).toBe(false);
    }
    const on = screen.getByRole('button', { name: 'Sposta giù Panca piana' });
    expect(on.hasAttribute('aria-disabled')).toBe(false);
    expect(on.disabled).toBe(false);
  });

  it('spostare un esercizio chiama reorder_exercise.php con la direzione e avvisa', async () => {
    await mount([forza]);
    handlers['reorder_exercise.php'] = () => json({ success: true });
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Sposta giù Panca piana' }));
    await waitFor(() => expect(calls('reorder_exercise.php')).toHaveLength(1));
    expect(JSON.parse(calls('reorder_exercise.php')[0][1].body)).toEqual({ day_id: 11, exercise_id: 101, direction: 'down' });
    expect((await screen.findByRole('alert')).textContent).toContain('Ordine degli esercizi aggiornato');
    await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
  });
});

describe('modifica nome e descrizione', () => {
  it('apre il dialog con i valori e salva con update_plan.php', async () => {
    await mount([forza]);
    handlers['update_plan.php'] = () => json({ success: true });
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Modifica nome e descrizione' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Nome scheda').value).toBe('Forza A');
    fireEvent.change(within(dialog).getByLabelText('Nome scheda'), { target: { value: 'Forza B' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Salva/ }));
    await waitFor(() => expect(calls('update_plan.php')).toHaveLength(1));
    expect(JSON.parse(calls('update_plan.php')[0][1].body)).toMatchObject({ plan_id: 1, name: 'Forza B', is_active: 1 });
    // la finestra, ancora a dissolvenza in corso, ha la sua regione `alert` vuota: l'avviso è l'altra
    await waitFor(() => expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain('Scheda aggiornata con successo'));
  });

  describe('l\'errore della richiesta', () => {
    const MSG = 'Questa scheda è in sola lettura.';
    const openEdit = async () => {
      startEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Modifica nome e descrizione' }));
      return screen.findByRole('dialog');
    };
    const saveButton = (dialog) => within(dialog).getByRole('button', { name: /^Salva/ });
    afterEach(() => vi.restoreAllMocks());

    it('senza errore la regione c\'è, dentro la finestra, sotto i campi, ed è vuota', async () => {
      await mount([forza]);
      const dialog = await openEdit();
      const region = within(dialog).getByRole('alert');
      expect(region.textContent).toBe('');
      for (const label of ['Nome scheda', 'Descrizione (opzionale)']) {
        expect(within(dialog).getByLabelText(label).compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    });

    it('un rifiuto del server (409) si legge dentro la finestra, che resta aperta con quello che si è scritto e i comandi accesi', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([forza]);
      handlers['update_plan.php'] = () => json({ success: false, message: MSG }, 409);
      const dialog = await openEdit();
      fireEvent.change(within(dialog).getByLabelText('Nome scheda'), { target: { value: 'Forza B' } });
      fireEvent.click(saveButton(dialog));
      await expectErrorInside(MSG);
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByLabelText('Nome scheda').value).toBe('Forza B');
      expect(saveButton(dialog).disabled).toBe(false);
      expect(within(dialog).getByRole('button', { name: 'Annulla' }).disabled).toBe(false);
    });

    it('rete assente: «Connessione non riuscita. Riprova.» dentro la finestra, che resta aperta', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([forza]);
      handlers['update_plan.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      const dialog = await openEdit();
      fireEvent.change(within(dialog).getByLabelText('Nome scheda'), { target: { value: 'Forza B' } });
      fireEvent.click(saveButton(dialog));
      await expectErrorInside('Connessione non riuscita. Riprova.');
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByLabelText('Nome scheda').value).toBe('Forza B');
    });

    it('a ogni invio l\'errore si svuota prima della richiesta, e se cade di nuovo il testo torna', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([forza]);
      handlers['update_plan.php'] = () => json({ success: false, message: MSG }, 409);
      const dialog = await openEdit();
      fireEvent.click(saveButton(dialog));
      await expectErrorInside(MSG);
      let answer;
      handlers['update_plan.php'] = () => new Promise((resolve) => { answer = () => resolve(json({ success: false, message: MSG }, 409)); });
      fireEvent.click(saveButton(dialog));
      await waitFor(() => expect(calls('update_plan.php')).toHaveLength(2));
      expect(within(dialog).getByRole('alert').textContent).toBe('');
      await act(async () => { answer(); });
      await expectErrorInside(MSG);
    });

    it('se il secondo invio riesce la finestra si chiude e la riuscita esce nella notifica della pagina', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([forza]);
      handlers['update_plan.php'] = () => json({ success: false, message: MSG }, 409);
      const dialog = await openEdit();
      fireEvent.click(saveButton(dialog));
      await expectErrorInside(MSG);
      handlers['update_plan.php'] = () => json({ success: true });
      fireEvent.click(saveButton(dialog));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect((await screen.findByRole('alert')).textContent).toContain('Scheda aggiornata con successo');
    });

    it('chiusa dopo un errore e riaperta la finestra non ha più l\'errore di prima', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([forza]);
      handlers['update_plan.php'] = () => json({ success: false, message: MSG }, 409);
      const dialog = await openEdit();
      fireEvent.click(saveButton(dialog));
      await expectErrorInside(MSG);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Modifica nome e descrizione' }));
      const reopened = await screen.findByRole('dialog');
      expect(within(reopened).getByRole('alert').textContent).toBe('');
    });
  });

  it('annullare e riaprire subito riparte dai valori della scheda', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Modifica nome e descrizione' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Nome scheda'), { target: { value: 'Scartato' } });
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifica nome e descrizione', hidden: true }));
    act(() => { vi.advanceTimersByTime(0); });
    expect(within(screen.getByRole('dialog')).getByLabelText('Nome scheda').value).toBe('Forza A');
  });
});

describe('modifica esercizio', () => {
  it('annullare e riaprire subito lo stesso esercizio riparte dai suoi valori', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Modifica esercizio Panca piana' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Recupero (s)'), { target: { value: '999' } });
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifica esercizio Panca piana', hidden: true }));
    act(() => { vi.advanceTimersByTime(0); });
    expect(within(screen.getByRole('dialog')).getByLabelText('Recupero (s)').value).toBe('120');
  });

  it('invia planned_sets (e non più sets/reps) a update_exercise.php', async () => {
    const records = [{ ...forza, days: [{ ...forza.days[0], exercises: [
      ex(101, 'Panca piana', { planned_sets: plannedSets(2, times(4, { min: 6, max: 8 })), rest: 120 }), forza.days[0].exercises[1],
    ] }] }];
    await mount(records);
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/ })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Riscaldamento').value).toBe('2');
    expect(within(dialog).getByLabelText('Serie').value).toBe('4');
    expect(within(dialog).getByLabelText('Ripetizioni').value).toBe('6-8');
    fireEvent.change(within(dialog).getByLabelText('Riscaldamento'), { target: { value: '3' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salva modifiche' }));
    await waitFor(() => expect(calls('update_exercise.php')).toHaveLength(1));
    const body = JSON.parse(calls('update_exercise.php')[0][1].body);
    expect(body.planned_sets.filter((set) => set.kind === 'warmup')).toHaveLength(3);
    expect(body.planned_sets.filter((set) => set.kind === 'working')).toHaveLength(4);
    for (const key of ['sets', 'warmup_sets', 'reps', 'intensity_technique']) expect(body).not.toHaveProperty(key);
  });

  it('salvataggio riuscito e rilettura che cade: la finestra si chiude, a schermo i valori salvati e nessun errore', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount([forza]);
    handlers['update_exercise.php'] = () => json({ success: true, workout_exercise: { ...forza.days[0].exercises[0], rest: 75 } });
    handlers['read_plans.php'] = () => notJson();
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/ })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Recupero (s)'), { target: { value: '75' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salva modifiche' }));
    await waitFor(() => expect(screen.getByText('4 × 6-8 · recupero: 75s')).toBeTruthy());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent).join(' | ');
    expect(alerts).toContain('Esercizio aggiornato con successo');
    expect(alerts).not.toMatch(/Errore|Il server non risponde|Connessione/);
  });

  it('chiudere la modifica di un esercizio e aprire subito quella di un altro mostra le serie del secondo e permette di salvare', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/ })[0]);
    const first = await screen.findByRole('dialog');
    expect(within(first).getByLabelText('Ripetizioni').value).toBe('6-8');
    vi.useFakeTimers();
    try {
      fireEvent.click(within(first).getByRole('button', { name: 'Annulla' }));
      fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/, hidden: true })[1]);
      act(() => { vi.advanceTimersByTime(300); });
    } finally {
      vi.useRealTimers();
    }
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByLabelText('Ripetizioni').value).toBe('12'));
    expect(within(dialog).getByLabelText('Serie').value).toBe('3');
    expect(within(dialog).getByRole('button', { name: 'Salva modifiche' }).disabled).toBe(false);
  });

  it('con un valore non valido "Salva modifiche" è disabilitato', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/ })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Ripetizioni'), { target: { value: '10-8' } });
    expect(within(dialog).getByRole('button', { name: 'Salva modifiche' }).disabled).toBe(true);
  });
});

describe('elimina esercizio', () => {
  it('il rosso resta nel dialogo: il bottone di conferma è pieno rosso', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Elimina esercizio/ })[0]);
    const confirm = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimina' });
    expect(confirm.classList.contains('MuiButton-containedError')).toBe(true);
    expect(getComputedStyle(confirm).backgroundColor).toBe(RED);
  });

  it('alla conferma il nome nel dialog sparisce subito, senza aspettare la dissolvenza', async () => {
    await mount([forza]);
    startEdit();
    fireEvent.click(screen.getAllByRole('button', { name: /^Elimina esercizio/ })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/^Esercizio:/)).toBeTruthy();
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Elimina' }));
    await act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });
    expect(calls('delete_exercise.php')).toHaveLength(1);
    expect(screen.queryByText(/^Esercizio:/)).toBeNull();
  });

  it('chiama delete_exercise.php con giorno ed esercizio e avvisa', async () => {
    await mount([forza]);
    handlers['delete_exercise.php'] = () => json({ success: true });
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina esercizio Croci ai cavi' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(calls('delete_exercise.php')).toHaveLength(1));
    expect(JSON.parse(calls('delete_exercise.php')[0][1].body)).toEqual({ day_id: 11, exercise_id: 102 });
    expect((await screen.findByRole('alert')).textContent).toContain('Esercizio eliminato con successo');
  });
});

describe('aggiungi esercizio', () => {
  const addOne = async (day) => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Aggiungi esercizio' })[day]);
    const dialog = await screen.findByRole('dialog');
    await act(async () => {});
    fireEvent.mouseDown(document.getElementById('mui-component-select-muscleGroup'));
    fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
    fireEvent.change(within(dialog).getByLabelText('Nome esercizio'), { target: { value: 'Panca' } });
    await act(async () => {});
    fireEvent.click(screen.getByRole('option', { name: 'Panca Piana' }));
    fireEvent.change(within(dialog).getByLabelText('Serie'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText('Ripetizioni'), { target: { value: '8-10' } });
    fireEvent.change(within(dialog).getByLabelText(/Recupero \(s\)/), { target: { value: '90' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi' }));
  };

  it('aggiunge l\'esercizio al giorno su cui si è premuto, con add_exercise.php', async () => {
    await mount([mk(1)]);
    handlers['add_exercise.php'] = () => json({ success: true });
    handlers['exercise/read_all.php'] = () => json({ records: [{ id: 7, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' }] });
    startEdit();
    await addOne(1);
    await waitFor(() => expect(calls('add_exercise.php')).toHaveLength(1));
    expect(JSON.parse(calls('add_exercise.php')[0][1].body)).toMatchObject({ day_id: 102, exercise_id: 7, rest: 90 });
    await waitFor(() => expect(screen.getAllByRole('alert').some((a) => a.textContent.includes('Esercizio aggiunto con successo'))).toBe(true));
  });
});

describe('elimina giorno', () => {
  it('chiede conferma (si perdono gli esercizi, non gli allenamenti registrati) e chiama delete_day.php', async () => {
    await mount([mk(1)]);
    handlers['delete_day.php'] = () => json({ success: true, message: 'Giorno eliminato' });
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina giorno Giorno 102' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Gli esercizi di questo giorno verranno eliminati/)).toBeTruthy();
    expect(within(dialog).getByText('Gli allenamenti già fatti restano nella cronologia.')).toBeTruthy();
    expect(calls('delete_day.php')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(calls('delete_day.php')).toHaveLength(1));
    expect(JSON.parse(calls('delete_day.php')[0][1].body)).toEqual({ day_id: 102 });
    await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
  });

  it('il comando ha il nome «Elimina giorno» visibile e quello accessibile col nome del giorno', async () => {
    await mount([mk(1)]);
    startEdit();
    const button = screen.getByRole('button', { name: 'Elimina giorno Giorno 101' });
    expect(button.textContent).toContain('Elimina giorno');
  });

  it('con un solo giorno il comando non c\'è', async () => {
    await mount([mk(1, { days: [day(101)] })]);
    startEdit();
    expect(screen.queryByRole('button', { name: /^Elimina giorno/ })).toBeNull();
  });

  it('un rifiuto del server si vede come errore', async () => {
    await mount([mk(1)]);
    handlers['delete_day.php'] = () => json({ success: false, code: 'last_day', message: 'Non puoi eliminare l\'ultimo giorno.' }, 409);
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina giorno Giorno 101' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimina' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Non puoi eliminare l\'ultimo giorno.');
  });

  describe('con un allenamento Focus in corso su quel giorno', () => {
    afterEach(() => localStorage.removeItem('gym_focus_workout_draft'));
    const draft = (id) => localStorage.setItem('gym_focus_workout_draft', JSON.stringify({ selectedDayId: id, selectedDay: day(id), startTime: '2026-11-16T10:00:00Z' }));

    it('spiega di salvarlo o scartarlo prima e non lascia confermare', async () => {
      draft(102);
      await mount([mk(1)]);
      startEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Elimina giorno Giorno 102' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/allenamento in corso su questo giorno/)).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Elimina' }).disabled).toBe(true);
      expect(calls('delete_day.php')).toHaveLength(0);
    });

    it('a chi ha la funzione focus_session_edit (Plus, Pro) il salvataggio riuscirebbe: l\'eliminazione resta possibile', async () => {
      draft(102);
      await mount([mk(1)], { user: PRO });
      startEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Elimina giorno Giorno 102' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).queryByText(/allenamento in corso/)).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Elimina' }).disabled).toBe(false);
    });

    it('un allenamento in corso su un altro giorno non blocca nulla', async () => {
      draft(101);
      await mount([mk(1)]);
      startEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Elimina giorno Giorno 102' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('button', { name: 'Elimina' }).disabled).toBe(false);
    });
  });
});

describe('aggiungi giorno', () => {
  const ADD = 'Aggiungi giorno';
  const addButton = () => screen.getByRole('button', { name: ADD });
  const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  const body = () => JSON.parse(calls('create_days.php')[0][1].body);
  const automatic = (days) => () => json({ weekly_goal: null, weekly_goal_default: days });
  const created = (id, name, order, goal = 3) => () => json({ message: 'Giorni creati', days: [{ id, name, day_order: order }], weekly_goal: goal }, 201);
  // Le schede come le rilegge il server dopo l'aggiunta
  const reread = (plan, id, name, order) => () => json({ records: [{ ...plan, days: [...plan.days, { id, name, day_order: order, exercises: [] }] }] });
  const sevenDays = Array.from({ length: 7 }, (_, i) => day(101 + i));
  const alerts = () => screen.queryAllByRole('alert').map((a) => a.textContent);
  const postCount = () => calls('create_days.php').length;
  afterEach(() => vi.restoreAllMocks());

  describe('il comando', () => {
    it('compare solo con «Modifica» acceso', async () => {
      await mount([mk(1)]);
      expect(screen.queryByRole('button', { name: ADD })).toBeNull();
      startEdit();
      expect(addButton()).toBeTruthy();
      fireEvent.click(toggle());
      expect(screen.queryByRole('button', { name: ADD })).toBeNull();
    });

    it('sta dopo l\'ultimo giorno e prima dei comandi della scheda, bordato e con il «+» davanti', async () => {
      await mount([mk(1)]);
      startEdit();
      const lastDay = screen.getByRole('button', { name: 'Elimina giorno Giorno 102' });
      const planControl = screen.getByRole('button', { name: 'Modifica nome e descrizione' });
      expect(lastDay.compareDocumentPosition(addButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(addButton().compareDocumentPosition(planControl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(addButton().classList.contains('MuiButton-outlined')).toBe(true);
      expect(addButton().querySelector('[data-testid="AddIcon"]')).toBeTruthy();
      expect(parseFloat(getComputedStyle(addButton()).minHeight)).toBeGreaterThanOrEqual(44);
    });

    it('in una scheda in sola lettura non c\'è', async () => {
      await mount([mk(1, { read_only: true, read_only_reason: 'plans_over_limit' })]);
      startEdit();
      expect(screen.queryByRole('button', { name: ADD })).toBeNull();
    });

    it('con i giorni al tetto del livello gratuito è spento e sotto dice il tetto, che Plus e Pro lo alzano e il link al confronto', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103), day(104)] })]);
      startEdit();
      const button = addButton();
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      const line = document.getElementById(button.getAttribute('aria-describedby'));
      expect(line.textContent).toBe('Una scheda può avere al massimo 4 giorni. Con Plus o Pro il limite è più alto.');
      expect(screen.getByRole('link', { name: 'Confronta i piani' })).toBeTruthy();
    });

    it('al tetto di Plus e Pro (14) dice il tetto, senza il livello superiore né il link', async () => {
      const days = Array.from({ length: 14 }, (_, i) => day(101 + i));
      await mount([mk(1, { days })], { user: PRO });
      startEdit();
      const button = addButton();
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      expect(document.getElementById(button.getAttribute('aria-describedby')).textContent).toBe('Una scheda può avere al massimo 14 giorni.');
      expect(screen.queryByText(/Con Plus o Pro/)).toBeNull();
      expect(screen.queryByRole('link', { name: 'Confronta i piani' })).toBeNull();
    });

    it('sotto il tetto è acceso e non ha nessuna riga', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103)] })]);
      startEdit();
      expect(addButton().disabled).toBe(false);
      expect(addButton().hasAttribute('aria-disabled')).toBe(false);
      expect(addButton().hasAttribute('aria-describedby')).toBe(false);
      expect(screen.queryByText(/al massimo/)).toBeNull();
    });

    it('senza i limiti dell\'account è acceso: decide il server', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103), day(104), day(105)] })], { user: { success: false } });
      startEdit();
      expect(addButton().disabled).toBe(false);
    });

    it('al tetto il tocco non manda nessuna richiesta, nemmeno la lettura dell\'obiettivo', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103), day(104)] })]);
      startEdit();
      const userReads = calls('user/read.php').length;
      fireEvent.click(addButton());
      await act(async () => {});
      expect(postCount()).toBe(0);
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('al tetto Invio e Spazio sul bottone non mandano nessuna richiesta', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103), day(104)] })]);
      startEdit();
      const userReads = calls('user/read.php').length;
      const button = addButton();
      button.focus();
      // jsdom non trasforma i tasti in clic, come fa il browser su un pulsante nativo (Invio alla pressione, Spazio al rilascio):
      // si mandano i tasti e poi il clic che ne verrebbe
      fireEvent.keyDown(button, { key: 'Enter', code: 'Enter' });
      fireEvent.click(button);
      fireEvent.keyDown(button, { key: ' ', code: 'Space' });
      fireEvent.keyUp(button, { key: ' ', code: 'Space' });
      fireEvent.click(button);
      await act(async () => {});
      expect(postCount()).toBe(0);
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('al tetto il bottone resta nel giro della tastiera (non è disabled) e ha l\'aspetto spento', async () => {
      await mount([mk(1, { days: [day(101), day(102), day(103), day(104)] })]);
      startEdit();
      const button = addButton();
      button.focus();
      expect(document.activeElement).toBe(button);
      expect(button.tabIndex).toBe(0);
      expect(getComputedStyle(button).opacity).toBe('0.5');
    });

    it('un\'aggiunta che porta la scheda al tetto lascia il fuoco sul bottone, ora con aria-disabled', async () => {
      const plan = mk(2, { days: [day(201), day(202), day(203)] });
      await mount([plan], { path: '/schede/2' });
      handlers['create_days.php'] = created(204, 'Giorno 4', 4);
      handlers['read_plans.php'] = reread(plan, 204, 'Giorno 4', 4);
      startEdit();
      addButton().focus();
      fireEvent.click(addButton());
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
      await waitFor(() => expect(addButton().getAttribute('aria-disabled')).toBe('true'));
      expect(addButton().disabled).toBe(false);
      expect(document.activeElement).toBe(addButton());
      expect(document.getElementById(addButton().getAttribute('aria-describedby')).textContent).toMatch(/al massimo 4 giorni/);
    });

    it('durante la richiesta il bottone resta acceso, con la rotellina e aria-busy, e il secondo tocco è ignorato', async () => {
      const plan = mk(2);
      await mount([plan], { path: '/schede/2' });
      let release;
      handlers['create_days.php'] = () => new Promise((resolve) => { release = () => resolve(created(203, 'Giorno 3', 3)()); });
      handlers['read_plans.php'] = reread(plan, 203, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      expect(addButton().disabled).toBe(false);
      expect(addButton().hasAttribute('aria-disabled')).toBe(false);
      fireEvent.click(addButton());
      await act(async () => {});
      expect(postCount()).toBe(1);
      release();
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
    });

    it('«Fatto» e «Modifica» di nuovo con la richiesta in corso: il bottone si rivede occupato, il tocco non manda una seconda richiesta e a richiesta finita è di nuovo libero', async () => {
      const plan = mk(2);
      await mount([plan], { path: '/schede/2' });
      let release;
      handlers['create_days.php'] = () => new Promise((resolve) => { release = () => resolve(created(203, 'Giorno 3', 3)()); });
      handlers['read_plans.php'] = reread(plan, 203, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      fireEvent.click(toggle());
      expect(screen.queryByRole('button', { name: ADD })).toBeNull();
      startEdit();
      expect(addButton().getAttribute('aria-busy')).toBe('true');
      expect(addButton().querySelector('.MuiButton-startIcon .MuiCircularProgress-root')).not.toBeNull();
      expect(addButton().querySelector('[data-testid="AddIcon"]')).toBeNull();
      expect(addButton().disabled).toBe(false);
      fireEvent.click(addButton());
      await act(async () => {});
      expect(postCount()).toBe(1);
      release();
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
      await waitFor(() => expect(addButton().hasAttribute('aria-busy')).toBe(false));
      handlers['create_days.php'] = created(204, 'Giorno 4', 4);
      fireEvent.click(addButton());
      await waitFor(() => expect(postCount()).toBe(2));
    });
  });

  describe('su una scheda non attiva', () => {
    const plan = mk(2);

    it('manda una sola richiesta con il nome «Giorno 3» e senza keep_weekly_goal, senza leggere l\'obiettivo', async () => {
      await mount([plan], { path: '/schede/2' });
      handlers['create_days.php'] = created(203, 'Giorno 3', 3);
      handlers['read_plans.php'] = reread(plan, 203, 'Giorno 3', 3);
      const userReads = calls('user/read.php').length;
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(postCount()).toBe(1));
      expect(body()).toEqual({ plan_id: 2, days: [{ name: 'Giorno 3' }] });
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
      expect(headings()).toEqual(['Giorno 201', 'Giorno 202', 'Giorno 3']);
    });

    it('con «Giorno 1» e «Giorno 3» già presenti il nuovo è «Giorno 4»', async () => {
      const gap = mk(2, { days: [day(201, 'Giorno 1'), day(202, 'Giorno 3')] });
      await mount([gap], { path: '/schede/2' });
      handlers['create_days.php'] = created(203, 'Giorno 4', 3);
      handlers['read_plans.php'] = reread(gap, 203, 'Giorno 4', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(postCount()).toBe(1));
      expect(body().days).toEqual([{ name: 'Giorno 4' }]);
    });

    it('il giorno compare dalla risposta anche se la rilettura cade, senza nessun errore', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([plan], { path: '/schede/2' });
      handlers['create_days.php'] = created(203, 'Giorno 3', 3);
      handlers['read_plans.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      startEdit();
      fireEvent.click(addButton());
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
      await waitFor(() => expect(calls('read_plans.php').length).toBeGreaterThan(1));
      await act(async () => {});
      expect(headings()).toEqual(['Giorno 201', 'Giorno 202', 'Giorno 3']);
      expect(alerts()).toEqual(['Giorno aggiunto.']);
    });

    it('un rifiuto del server (409) mostra il suo testo e non aggiunge nessun giorno', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([plan], { path: '/schede/2' });
      handlers['create_days.php'] = () => json({ success: false, code: 'too_many_days', message: 'Troppi giorni per questa scheda.' }, 409);
      startEdit();
      fireEvent.click(addButton());
      expect((await screen.findByRole('alert')).textContent).toContain('Troppi giorni per questa scheda.');
      expect(headings()).toEqual(['Giorno 201', 'Giorno 202']);
    });

    it('la rete che cade dà l\'errore di rete e nessun giorno', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([plan], { path: '/schede/2' });
      handlers['create_days.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      startEdit();
      fireEvent.click(addButton());
      expect((await screen.findByRole('alert')).textContent).toContain('Connessione non riuscita');
      expect(headings()).toEqual(['Giorno 201', 'Giorno 202']);
    });

    it('un secondo tocco mentre la richiesta è in corso non ne manda un\'altra', async () => {
      await mount([plan], { path: '/schede/2' });
      let answer;
      handlers['create_days.php'] = () => new Promise((resolve) => { answer = () => resolve(json({ days: [{ id: 203, name: 'Giorno 3', day_order: 3 }], weekly_goal: 2 }, 201)); });
      handlers['read_plans.php'] = reread(plan, 203, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      fireEvent.click(addButton());
      await act(async () => {});
      expect(postCount()).toBe(1);
      await act(async () => { answer(); });
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
      expect(postCount()).toBe(1);
    });
  });

  describe('su una scheda attiva', () => {
    const plan = mk(1);
    const open = async (records, goal) => {
      await mount(records);
      handlers['user/read.php'] = goal;
      handlers['read_plans.php'] = reread(records[0], 103, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
    };

    it('con l\'obiettivo automatico che cambierebbe chiede cosa fare, senza mandare niente', async () => {
      await open([plan], automatic(2));
      const dialog = await screen.findByRole('dialog', { name: 'Obiettivo settimanale' });
      expect(within(dialog).getByText('L\'obiettivo settimanale segue la scheda: da 2 a 3 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.')).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Aggiungi e porta a 3' })).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' })).toBeTruthy();
      expect(postCount()).toBe(0);
    });

    it('«Aggiungi e porta a 3» manda la richiesta senza keep_weekly_goal e avvisa con l\'obiettivo', async () => {
      await open([plan], automatic(2));
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 3);
      const dialog = await screen.findByRole('dialog');
      handlers['user/read.php'] = automatic(3);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e porta a 3' }));
      await waitFor(() => expect(postCount()).toBe(1));
      expect(body()).toEqual({ plan_id: 1, days: [{ name: 'Giorno 3' }] });
      expect(await screen.findByText('Giorno aggiunto. Obiettivo settimanale: 3 allenamenti.')).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(headings()).toEqual(['Giorno 101', 'Giorno 102', 'Giorno 3']);
    });

    it('«Aggiungi e resta a 2» manda keep_weekly_goal: true e avvisa che l\'obiettivo resta', async () => {
      await open([plan], automatic(2));
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 2);
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Aggiungi e resta a 2' }));
      await waitFor(() => expect(postCount()).toBe(1));
      expect(body()).toEqual({ plan_id: 1, days: [{ name: 'Giorno 3' }], keep_weekly_goal: true });
      expect(await screen.findByText('Giorno aggiunto. Obiettivo settimanale: 2 allenamenti.')).toBeTruthy();
    });

    // Una lettura dell'obiettivo che risponde quando si decide (`release()`)
    const slowRead = (answer) => {
      let release;
      handlers['user/read.php'] = () => new Promise((resolve) => { release = () => resolve(answer()); });
      return () => act(async () => { release(); });
    };

    it('«Fatto» e «Modifica» di nuovo mentre l\'obiettivo si legge: il bottone è occupato, il tocco non rilegge e non manda niente; la scelta si apre alla risposta', async () => {
      await mount([plan]);
      const answer = slowRead(automatic(2));
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      const userReads = calls('user/read.php').length;
      fireEvent.click(toggle());
      startEdit();
      expect(addButton().getAttribute('aria-busy')).toBe('true');
      fireEvent.click(addButton());
      await act(async () => {});
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(postCount()).toBe(0);
      await answer();
      expect(await screen.findAllByRole('dialog')).toHaveLength(1);
      expect(postCount()).toBe(0);
    });

    it.each([
      ['«Aggiungi e porta a 3»', 'Aggiungi e porta a 3', { plan_id: 1, days: [{ name: 'Giorno 3' }] }],
      ['«Aggiungi e resta a 2»', 'Aggiungi e resta a 2', { plan_id: 1, days: [{ name: 'Giorno 3' }], keep_weekly_goal: true }],
    ])('«Fatto» mentre l\'obiettivo si legge: la scelta si apre lo stesso e %s aggiunge il giorno', async (_name, answerName, expectedBody) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount([plan]);
      const answer = slowRead(automatic(2));
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 3);
      handlers['read_plans.php'] = reread(plan, 103, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      fireEvent.click(toggle());
      expect(screen.queryByRole('button', { name: ADD })).toBeNull();
      await answer();
      const dialog = await screen.findByRole('dialog', { name: 'Obiettivo settimanale' });
      expect(postCount()).toBe(0);
      handlers['user/read.php'] = automatic(3);
      fireEvent.click(within(dialog).getByRole('button', { name: answerName }));
      await waitFor(() => expect(postCount()).toBe(1));
      expect(body()).toEqual(expectedBody);
      expect(await screen.findByText(/^Giorno aggiunto\./)).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('«Fatto» mentre l\'obiettivo si legge: la X della scelta non aggiunge niente', async () => {
      await mount([plan]);
      const answer = slowRead(automatic(2));
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      fireEvent.click(toggle());
      await answer();
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(postCount()).toBe(0);
      expect(headings()).toEqual(['Giorno 101', 'Giorno 102']);
    });

    it('«Fatto» mentre l\'obiettivo si legge e non c\'è nessuna scelta da fare: il giorno si aggiunge lo stesso', async () => {
      await mount([plan]);
      const answer = slowRead(() => json({ weekly_goal: 4, weekly_goal_default: 2 }));
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 4);
      handlers['read_plans.php'] = reread(plan, 103, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      fireEvent.click(toggle());
      await answer();
      await waitFor(() => expect(postCount()).toBe(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(body()).toEqual({ plan_id: 1, days: [{ name: 'Giorno 3' }] });
      expect(await screen.findByText('Giorno aggiunto.')).toBeTruthy();
    });

    it.each([
      ['con una scelta da fare', automatic(2)],
      ['senza nessuna scelta', () => json({ weekly_goal: 4, weekly_goal_default: 2 })],
    ])('pagina lasciata mentre l\'obiettivo si legge, %s: quando la lettura arriva non si aggiunge niente e non c\'è nessun errore', async (_name, goal) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await mount([plan]);
      const answer = slowRead(goal);
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
      cleanup();
      await answer();
      await act(async () => {});
      expect(postCount()).toBe(0);
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleWarn).not.toHaveBeenCalled();
    });

    it('la scelta chiusa con la X lascia il bottone libero: un nuovo tocco rilegge e riapre la scelta', async () => {
      await open([plan], automatic(2));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(addButton().hasAttribute('aria-busy')).toBe(false);
      const userReads = calls('user/read.php').length;
      fireEvent.click(addButton());
      expect(await screen.findByRole('dialog')).toBeTruthy();
      expect(calls('user/read.php')).toHaveLength(userReads + 1);
      expect(postCount()).toBe(0);
    });

    describe('passando a un\'altra scheda con la stessa pagina montata', () => {
      const goToPlan2 = async (goal) => {
        await mount([plan, mk(2)], { extra: <GoToPlan2 /> });
        const answer = slowRead(goal);
        handlers['create_days.php'] = created(103, 'Giorno 3', 3, 3);
        startEdit();
        fireEvent.click(addButton());
        await waitFor(() => expect(addButton().getAttribute('aria-busy')).toBe('true'));
        fireEvent.click(screen.getByRole('button', { name: 'Vai alla scheda 2' }));
        await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheda 2'));
        return answer;
      };

      it('la lettura dell\'obiettivo della scheda 1 che arriva non apre la scelta sulla scheda 2 e il bottone della scheda 2 è libero', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const answer = await goToPlan2(automatic(2));
        expect(addButton().hasAttribute('aria-busy')).toBe(false);
        await answer();
        await act(async () => {});
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(postCount()).toBe(0);
        expect(consoleError).not.toHaveBeenCalled();
      });

      it('senza nessuna scelta da fare il giorno si aggiunge alla scheda 1, quella toccata, e non alla 2', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const answer = await goToPlan2(() => json({ weekly_goal: 4, weekly_goal_default: 2 }));
        await answer();
        await waitFor(() => expect(postCount()).toBe(1));
        expect(body()).toEqual({ plan_id: 1, days: [{ name: 'Giorno 3' }] });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(consoleError).not.toHaveBeenCalled();
      });
    });

    it('la X chiude la finestra senza aggiungere niente', async () => {
      await open([plan], automatic(2));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(postCount()).toBe(0);
      expect(headings()).toEqual(['Giorno 101', 'Giorno 102']);
    });

    it('se il server rifiuta la finestra resta aperta e l\'errore si legge dentro la finestra', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open([plan], automatic(2));
      handlers['create_days.php'] = () => json({ success: false, code: 'plan_read_only', message: 'Scheda in sola lettura.' }, 409);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' }));
      await expectErrorInside('Scheda in sola lettura.');
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' }).disabled).toBe(false);
    });

    it('rete assente: «Connessione non riuscita. Riprova.» dentro la finestra, che resta aperta', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open([plan], automatic(2));
      handlers['create_days.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e porta a 3' }));
      await expectErrorInside('Connessione non riuscita. Riprova.');
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByRole('button', { name: 'Aggiungi e porta a 3' }).disabled).toBe(false);
    });

    it('senza errore la regione c\'è, dentro la finestra, ed è vuota', async () => {
      await open([plan], automatic(2));
      expect(within(await screen.findByRole('dialog')).getByRole('alert').textContent).toBe('');
    });

    it('a ogni invio l\'errore si svuota prima della richiesta; se il secondo riesce la finestra si chiude e la riuscita esce nella notifica', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open([plan], automatic(2));
      handlers['create_days.php'] = () => json({ success: false, code: 'plan_read_only', message: 'Scheda in sola lettura.' }, 409);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' }));
      await expectErrorInside('Scheda in sola lettura.');
      let answer;
      handlers['create_days.php'] = () => new Promise((resolve) => { answer = () => resolve(created(103, 'Giorno 3', 3, 2)()); });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' }));
      await waitFor(() => expect(postCount()).toBe(2));
      expect(within(dialog).getByRole('alert').textContent).toBe('');
      await act(async () => { answer(); });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(await screen.findByText(/^Giorno aggiunto/)).toBeTruthy();
    });

    it('chiusa dopo un errore e riaperta la finestra non ha più l\'errore di prima', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open([plan], automatic(2));
      handlers['create_days.php'] = () => json({ success: false, code: 'plan_read_only', message: 'Scheda in sola lettura.' }, 409);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi e resta a 2' }));
      await expectErrorInside('Scheda in sola lettura.');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(addButton());
      const reopened = await screen.findByRole('dialog');
      expect(within(reopened).getByRole('alert').textContent).toBe('');
    });

    it('con un obiettivo scelto non chiede niente e aggiunge subito', async () => {
      await mount([plan]);
      handlers['user/read.php'] = () => json({ weekly_goal: 4, weekly_goal_default: 2 });
      handlers['create_days.php'] = created(103, 'Giorno 3', 3, 4);
      handlers['read_plans.php'] = reread(plan, 103, 'Giorno 3', 3);
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(postCount()).toBe(1));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(body()).toEqual({ plan_id: 1, days: [{ name: 'Giorno 3' }] });
    });

    it('con 7 giorni (l\'obiettivo automatico è già fermo a 7) non legge l\'obiettivo e aggiunge subito', async () => {
      const seven = mk(1, { days: sevenDays });
      await mount([seven], { user: PRO });
      handlers['create_days.php'] = created(108, 'Giorno 8', 8, 7);
      handlers['read_plans.php'] = reread(seven, 108, 'Giorno 8', 8);
      const userReads = calls('user/read.php').length;
      startEdit();
      fireEvent.click(addButton());
      await waitFor(() => expect(postCount()).toBe(1));
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(body().days).toEqual([{ name: 'Giorno 8' }]);
    });

    it('se la lettura dell\'obiettivo cade avvisa e non aggiunge niente', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await open([plan], () => Promise.reject(new TypeError('Failed to fetch')));
      expect((await screen.findByRole('alert')).textContent).toContain('Connessione non riuscita');
      expect(postCount()).toBe(0);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('un secondo tocco mentre l\'obiettivo si legge non apre due volte la scelta', async () => {
      await mount([plan]);
      let answer;
      handlers['user/read.php'] = () => new Promise((resolve) => { answer = () => resolve(json({ weekly_goal: null, weekly_goal_default: 2 })); });
      startEdit();
      fireEvent.click(addButton());
      fireEvent.click(addButton());
      await act(async () => { answer(); });
      expect(await screen.findAllByRole('dialog')).toHaveLength(1);
      expect(calls('user/read.php')).toHaveLength(2);
    });
  });

  describe('«Elimina giorno» sulla scheda attiva', () => {
    const openDelete = async (records, goal) => {
      await mount(records);
      handlers['user/read.php'] = goal;
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: /^Elimina giorno/ })[0]);
      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('Gli allenamenti già fatti restano nella cronologia.');
      await act(async () => {});
      return dialog;
    };
    const threeDays = mk(1, { days: [day(101), day(102), day(103)] });

    it('con l\'obiettivo automatico dice che passa da 3 a 2 allenamenti', async () => {
      const dialog = await openDelete([threeDays], automatic(3));
      expect(within(dialog).getByText('L\'obiettivo settimanale passa da 3 a 2 allenamenti, da questa settimana.')).toBeTruthy();
    });

    it('da 2 giorni a 1 dice «1 allenamento»', async () => {
      const dialog = await openDelete([mk(1)], automatic(2));
      expect(within(dialog).getByText('L\'obiettivo settimanale passa da 2 a 1 allenamento, da questa settimana.')).toBeTruthy();
    });

    it('con un obiettivo scelto non ne parla', async () => {
      const dialog = await openDelete([threeDays], () => json({ weekly_goal: 4, weekly_goal_default: 3 }));
      expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
    });

    it('con più di 7 giorni (obiettivo fermo a 7) non ne parla e non legge l\'obiettivo', async () => {
      const nine = mk(1, { days: Array.from({ length: 9 }, (_, i) => day(101 + i)) });
      await mount([nine], { user: PRO });
      const userReads = calls('user/read.php').length;
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: /^Elimina giorno/ })[0]);
      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('Gli allenamenti già fatti restano nella cronologia.');
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
    });

    it('con la lettura che cade la conferma resta com\'era, senza errori', async () => {
      const dialog = await openDelete([threeDays], () => Promise.reject(new TypeError('Failed to fetch')));
      expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Elimina' }).disabled).toBe(false);
      expect(screen.queryAllByRole('alert')).toHaveLength(0);
    });

    it('su una scheda non attiva non legge l\'obiettivo e non ne parla', async () => {
      await mount([mk(2)], { path: '/schede/2' });
      const userReads = calls('user/read.php').length;
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: /^Elimina giorno/ })[0]);
      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('Gli allenamenti già fatti restano nella cronologia.');
      expect(calls('user/read.php')).toHaveLength(userReads);
      expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
    });
  });

  it('in inglese i testi sono tradotti', async () => {
    await i18n.changeLanguage('en');
    try {
      await mount([mk(1)]);
      handlers['user/read.php'] = automatic(2);
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add day' }));
      const dialog = await screen.findByRole('dialog', { name: 'Weekly goal' });
      expect(within(dialog).getByText('The weekly goal follows your plan: from 2 to 3 workouts. A change made from Wednesday to Sunday applies from the following Monday.')).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Add and raise to 3' })).toBeTruthy();
      expect(within(dialog).getByRole('button', { name: 'Add and stay at 2' })).toBeTruthy();
    } finally {
      await i18n.changeLanguage('it');
    }
  });
});

describe('rinomina giorno', () => {
  const RENAME = /^Rinomina /;
  const renameButton = (name) => screen.getByRole('button', { name: `Rinomina ${name}` });
  const headings = () => screen.getAllByRole('heading', { level: 2 });
  const saved = (name, id = 102) => () => json({ success: true, message: 'Giorno rinominato.', day: { id, name, day_order: 2 } });
  const openRename = async (name = 'Giorno 102') => {
    startEdit();
    fireEvent.click(renameButton(name));
    return screen.findByRole('dialog');
  };
  // Le schede rilette dopo la rinomina non arrivano mai: a schermo resta quello che ha detto la risposta del server
  const holdReread = () => { handlers['read_plans.php'] = () => new Promise(() => {}); };
  afterEach(() => vi.restoreAllMocks());

  describe('il nome del giorno', () => {
    it('fuori da «Modifica» è solo il titolo: nessun pulsante, nessuna matita', async () => {
      await mount([mk(1)]);
      expect(screen.queryAllByRole('button', { name: RENAME })).toHaveLength(0);
      for (const h of headings()) {
        expect(h.querySelector('button')).toBeNull();
        expect(h.querySelector('[data-testid="EditIcon"]')).toBeNull();
      }
      expect(headings().map((h) => h.textContent)).toEqual(['Giorno 101', 'Giorno 102']);
    });

    it('con «Modifica» acceso ogni giorno ha un pulsante «Rinomina {nome}» dentro il suo titolo h2, con la matita', async () => {
      await mount([mk(1)]);
      startEdit();
      for (const name of ['Giorno 101', 'Giorno 102']) {
        const button = renameButton(name);
        const heading = button.closest('h2');
        expect(heading).toBeTruthy();
        expect(heading.textContent).toBe(name);
        expect(button.querySelector('[data-testid="EditIcon"]')).toBeTruthy();
        expect(button.textContent).toBe(name);
      }
      expect(headings()).toHaveLength(2);
    });

    it('spento «Modifica» il nome torna un titolo semplice', async () => {
      await mount([mk(1)]);
      startEdit();
      fireEvent.click(toggle());
      expect(screen.queryAllByRole('button', { name: RENAME })).toHaveLength(0);
    });

    it('il pulsante ha almeno 44 px di altezza e di larghezza, e un nome lungo va a capo senza uscire dal riquadro', async () => {
      await mount([mk(1, { days: [day(101, 'Un giorno con un nome molto lungo che deve andare a capo e Supercalifragilistichespiralidoso')] })]);
      startEdit();
      const button = screen.getByRole('button', { name: /^Rinomina Un giorno con/ });
      const style = getComputedStyle(button);
      expect(parseFloat(style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(getComputedStyle(button.querySelector('span')).overflowWrap).toBe('anywhere');
      expect(getComputedStyle(button.querySelector('span')).minWidth).toBe('0px');
      expect(style.maxWidth).toMatch(/^calc\(100%/);
    });

    it('il pulsante prende il fuoco con la tastiera (è un vero <button>)', async () => {
      await mount([mk(1)]);
      startEdit();
      expect(renameButton('Giorno 101').tagName).toBe('BUTTON');
      expect(renameButton('Giorno 101').getAttribute('type')).toBe('button');
      expect(renameButton('Giorno 101').tabIndex).toBe(0);
    });

    it.each(['plans_over_limit', 'days_over_limit'])('con la scheda in sola lettura (%s) il nome non si tocca nemmeno in «Modifica»', async (reason) => {
      await mount([mk(1, { read_only: true, read_only_reason: reason })]);
      startEdit();
      expect(screen.queryAllByRole('button', { name: RENAME })).toHaveLength(0);
      expect(headings().map((h) => h.textContent)).toEqual(['Giorno 101', 'Giorno 102']);
    });
  });

  describe('la finestra', () => {
    it('il tocco apre «Rinomina giorno» con il nome di quel giorno già scritto', async () => {
      await mount([mk(1)]);
      const dialog = await openRename('Giorno 101');
      expect(within(dialog).getByRole('heading', { name: 'Rinomina giorno' })).toBeTruthy();
      expect(within(dialog).getByLabelText('Nome del giorno').value).toBe('Giorno 101');
      expect(calls('update_day.php')).toHaveLength(0);
    });

    it('«Salva» manda una sola POST con { day_id, name }, il nome cambia subito dalla risposta (anche se la rilettura non arriva), avviso, finestra chiusa', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = saved('Gambe');
      const dialog = await openRename();
      holdReread();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: '  Gambe ' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await waitFor(() => expect(calls('update_day.php')).toHaveLength(1));
      expect(JSON.parse(calls('update_day.php')[0][1].body)).toEqual({ day_id: 102, name: 'Gambe' });
      // la finestra, ancora a dissolvenza in corso, ha la sua regione `alert` vuota: l'avviso è l'altra
      await waitFor(() => expect(screen.getAllByRole('alert').map((a) => a.textContent)).toContain('Giorno rinominato.'));
      expect(headings().map((h) => h.textContent)).toEqual(['Giorno 101', 'Gambe']);
      expect(renameButton('Gambe')).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('a finestra chiusa il fuoco torna sul nome del giorno rinominato', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = saved('Gambe');
      const dialog = await openRename();
      holdReread();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(renameButton('Gambe')));
    });

    it('annullando il fuoco torna sul nome del giorno, senza richieste', async () => {
      await mount([mk(1)]);
      const dialog = await openRename('Giorno 101');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(renameButton('Giorno 101')));
      expect(calls('update_day.php')).toHaveLength(0);
    });

    it('nome uguale: chiude senza nessuna richiesta', async () => {
      await mount([mk(1)]);
      const dialog = await openRename();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(calls('update_day.php')).toHaveLength(0);
    });

    it('un rifiuto del server (409) si legge dentro la finestra, che resta aperta con il nome scritto e i comandi accesi', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = () => json({ success: false, code: 'plan_read_only', message: 'Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.' }, 409);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const dialog = await openRename();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await expectErrorInside('Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni.');
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(within(dialog).getByLabelText('Nome del giorno').value).toBe('Gambe');
      expect(within(dialog).getByRole('button', { name: 'Salva' }).disabled).toBe(false);
      expect(within(dialog).getByRole('button', { name: 'Annulla' }).disabled).toBe(false);
      expect(screen.getByRole('button', { name: 'Rinomina Giorno 102', hidden: true })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Rinomina Gambe', hidden: true })).toBeNull();
    });

    it('rete assente: «Connessione non riuscita. Riprova.» dentro la finestra, che resta aperta', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const dialog = await openRename();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await expectErrorInside('Connessione non riuscita. Riprova.');
      expect(screen.getByRole('dialog')).toBe(dialog);
    });

    it('senza errore la regione c\'è, dentro la finestra, ed è vuota', async () => {
      await mount([mk(1)]);
      const dialog = await openRename();
      expect(within(dialog).getByRole('alert').textContent).toBe('');
    });

    it('a ogni invio l\'errore si svuota prima della richiesta; se il secondo riesce la finestra si chiude e la riuscita esce nella notifica', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const dialog = await openRename();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await expectErrorInside('Connessione non riuscita. Riprova.');
      let answer;
      handlers['update_day.php'] = () => new Promise((resolve) => { answer = () => resolve(saved('Gambe')()); });
      holdReread();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await waitFor(() => expect(calls('update_day.php')).toHaveLength(2));
      expect(within(dialog).getByRole('alert').textContent).toBe('');
      await act(async () => { answer(); });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect((await screen.findByRole('alert')).textContent).toContain('Giorno rinominato.');
    });

    it('chiusa dopo un errore e riaperta la finestra non ha più l\'errore di prima, anche su un altro giorno', async () => {
      await mount([mk(1)]);
      handlers['update_day.php'] = () => Promise.reject(new TypeError('Failed to fetch'));
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const dialog = await openRename();
      fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
      await expectErrorInside('Connessione non riuscita. Riprova.');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annulla' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      fireEvent.click(renameButton('Giorno 101'));
      const other = await screen.findByRole('dialog');
      expect(within(other).getByLabelText('Nome del giorno').value).toBe('Giorno 101');
      expect(within(other).getByRole('alert').textContent).toBe('');
    });
  });

  it('il nome nuovo vale anche per il comando «Elimina giorno»', async () => {
    await mount([mk(1)]);
    handlers['update_day.php'] = saved('Gambe');
    const dialog = await openRename();
    holdReread();
    fireEvent.change(within(dialog).getByLabelText('Nome del giorno'), { target: { value: 'Gambe' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Elimina giorno Gambe' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Elimina giorno Giorno 102' })).toBeNull();
  });

  it('in inglese il pulsante e la finestra sono tradotti', async () => {
    await i18n.changeLanguage('en');
    try {
      await mount([mk(1)]);
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      fireEvent.click(screen.getByRole('button', { name: 'Rename Giorno 101' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: 'Rename day' })).toBeTruthy();
      expect(within(dialog).getByLabelText('Day name').value).toBe('Giorno 101');
    } finally {
      await i18n.changeLanguage('it');
    }
  });
});

describe('elimina scheda', () => {
  const CRONOLOGIA = 'Gli allenamenti già fatti restano nella cronologia.';
  const RISE = 'L\'obiettivo settimanale passa da 1 a 3 allenamenti. Un cambio fatto da mercoledì a domenica vale dal lunedì successivo.';
  const DROP = 'L\'obiettivo settimanale passa da 5 a 3 allenamenti, da questa settimana.';
  const inactive = { ...forza, is_active: 0 };
  const apri = async (records, goal, path = '/schede/1') => {
    await mount(records, { path });
    handlers['user/read.php'] = goal;
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina scheda' }));
    return screen.findByRole('dialog');
  };

  it('dice sempre che la cronologia resta', async () => {
    const dialog = await apri([inactive], () => json({}));
    expect(within(dialog).getByText(CRONOLOGIA)).toBeTruthy();
  });

  it('con la scheda attiva che porta l\'obiettivo a 3 e nessun obiettivo scelto: se scende dice «da questa settimana»', async () => {
    const dialog = await apri([forza], () => json({ weekly_goal: null, weekly_goal_default: 5 }));
    expect(await within(dialog).findByText(DROP)).toBeTruthy();
  });

  it('se sale (scheda da 1 o 2 giorni) dice la regola del lunedì, non «da questa settimana»', async () => {
    const dialog = await apri([forza], () => json({ weekly_goal: null, weekly_goal_default: 1 }));
    expect(await within(dialog).findByText(RISE)).toBeTruthy();
    expect(within(dialog).queryByText(/da questa settimana/)).toBeNull();
  });

  it('nella settimana di una salita rimandata (in vigore 3, da lunedì 4) l\'eliminazione la annulla: nessuna riga', async () => {
    const dialog = await apri([forza], () => json({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_default_pending: { goal: 4, from: '2027-01-04' } }));
    await within(dialog).findByText(CRONOLOGIA);
    await act(async () => {});
    expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
  });

  it('se l\'utente ha scelto un obiettivo non ne parla', async () => {
    const dialog = await apri([forza], () => json({ weekly_goal: 2, weekly_goal_default: 1 }));
    await within(dialog).findByText(CRONOLOGIA);
    await act(async () => {});
    expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
  });

  it('se l\'obiettivo è già quello senza scheda (3) non c\'è nulla da avvisare', async () => {
    const dialog = await apri([forza], () => json({ weekly_goal: null, weekly_goal_default: 3 }));
    await within(dialog).findByText(CRONOLOGIA);
    await act(async () => {});
    expect(within(dialog).queryByText(/L'obiettivo settimanale passa/)).toBeNull();
  });

  it('con una scheda non attiva non ne parla e non chiede l\'obiettivo al server', async () => {
    await mount([inactive]);
    const prima = calls('user/read.php').length;
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina scheda' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(CRONOLOGIA);
    expect(calls('user/read.php')).toHaveLength(prima);
  });

  it('la risposta tardiva arrivata dopo la conferma non rimette l\'avviso nel dialogo che si sta chiudendo', async () => {
    let rispondi;
    await mount([forza]);
    handlers['user/read.php'] = () => new Promise((resolve) => { rispondi = () => resolve(json({ weekly_goal: null, weekly_goal_default: 1 })); });
    startEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Elimina scheda' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(calls('delete_plan.php')).toHaveLength(1));
    await act(async () => { rispondi(); });
    expect(screen.queryByText(RISE)).toBeNull();
  });

  it('eliminata la scheda si torna all\'elenco', async () => {
    const dialog = await apri([forza], () => json({}));
    handlers['delete_plan.php'] = () => json({ success: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(calls('delete_plan.php')).toHaveLength(1));
    expect(JSON.parse(calls('delete_plan.php')[0][1].body)).toEqual({ plan_id: 1 });
    expect(await screen.findByText('ELENCO')).toBeTruthy();
    expect(screen.getByTestId('stato').textContent).toBe('{"notice":"Scheda eliminata con successo"}');
  });

  it('se il server rifiuta si resta sulla pagina, con l\'errore', async () => {
    const dialog = await apri([forza], () => json({}));
    handlers['delete_plan.php'] = () => json({ success: false, message: 'Non si può' }, 409);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Elimina' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Non si può');
    expect(screen.queryByText('ELENCO')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Forza A');
  });
});

describe('scheda che non c\'è', () => {
  it('un id che non è dell\'utente riporta all\'elenco', async () => {
    handlers = {};
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ records: [mk(1)] }))));
    render(
      <MemoryRouter initialEntries={['/schede/99']}>
        <Routes><Route path="/schede" element={<div>ELENCO</div>} /><Route path="/schede/:id" element={<PlanPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('ELENCO')).toBeTruthy();
  });

  it('durante il caricamento non torna all\'elenco: c\'è l\'indicatore', async () => {
    let rispondi;
    vi.stubGlobal('fetch', vi.fn((url) => (String(url).includes('read_plans.php')
      ? new Promise((resolve) => { rispondi = () => resolve(json({ records: [mk(1)] })); })
      : Promise.resolve(json(FREE)))));
    render(
      <ThemeModeProvider>
        <MemoryRouter initialEntries={['/schede/1']}>
          <Routes><Route path="/schede" element={<div>ELENCO</div>} /><Route path="/schede/:id" element={<PlanPage />} /></Routes>
        </MemoryRouter>
      </ThemeModeProvider>,
    );
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText('ELENCO')).toBeNull();
    await act(async () => { rispondi(); });
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Scheda 1');
  });
});

// Scheda in sola lettura: l'avviso sta nella pagina; i comandi spenti o nascosti sono gli stessi della card di prima.
describe('scheda in sola lettura', () => {
  const readOnly = (reason, days = 2, id = 1) => mk(id, {
    read_only: true, read_only_reason: reason, days: Array.from({ length: days }, (_, i) => day(101 + i)),
  });

  it.each([
    ['plans_over_limit', 2, /Hai più di 2 schede: sono in sola lettura finché non ne elimini alcune/],
    ['days_over_limit', 5, /Questa scheda ha più di 4 giorni: è in sola lettura finché non ne elimini alcuni/],
  ])('(%s) avvisa col numero del server, nasconde i comandi bloccati e lascia gli altri', async (reason, days, notice) => {
    await mount([readOnly(reason, days)]);
    expect(screen.getAllByText(notice)).toHaveLength(1);
    expect(screen.getByText(/Con Plus o Pro il limite è più alto/)).toBeTruthy();
    startEdit();
    expect(screen.queryByRole('button', { name: 'Aggiungi esercizio' })).toBeNull();
    for (const re of [/^Modifica esercizio/, /^Elimina esercizio/, /^Sposta su/, /^Sposta giù/]) {
      expect(screen.queryAllByRole('button', { name: re })).toHaveLength(0);
    }
    expect(screen.getByRole('button', { name: 'Modifica nome e descrizione' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elimina scheda' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Elimina giorno/ })).toHaveLength(days);
  });

  it('«Elimina giorno», rimasto solo sulla sua riga, sta a filo a sinistra a ogni larghezza', async () => {
    await mount([readOnly('plans_over_limit')]);
    startEdit();
    const bottone = screen.getAllByRole('button', { name: /^Elimina giorno/ })[0];
    const rientro = getComputedStyle(bottone).paddingLeft;
    expect(parseFloat(rientro)).toBeGreaterThan(0);
    expect(getComputedStyle(bottone).marginLeft).toBe(`-${rientro}`);
    // da sm in su nessuna regola lo sposta a destra, come accade quando ha accanto «Aggiungi esercizio»
    for (const larghezza of [600, 900, 1200, 1536]) {
      const da = mediaStyle(bottone, larghezza);
      expect(da['margin-left']).toBeUndefined();
      expect(da['margin-right']).toBeUndefined();
    }
  });

  it.each([
    ['plans_over_limit', /Hai più schede del limite consentito: sono in sola lettura/],
    ['days_over_limit', /Questa scheda ha più giorni del limite consentito: è in sola lettura/],
  ])('(%s) senza i limiti dell\'account l\'avviso c\'è comunque, senza numero', async (reason, notice) => {
    await mount([readOnly(reason, 5)], { user: { success: false } });
    expect(screen.getAllByText(notice)).toHaveLength(1);
    expect(screen.queryByText(/Con Plus o Pro/)).toBeNull();
  });

  it('un motivo sconosciuto o assente: l\'avviso «troppe schede»', async () => {
    await mount([readOnly('altro', 2, 1)]);
    expect(screen.getAllByText(/Hai più di 2 schede: sono in sola lettura/)).toHaveLength(1);
  });

  it('per Plus e Pro il messaggio non cita il livello superiore', async () => {
    await mount([readOnly('plans_over_limit')], { user: { ...PRO, limits: { plans: 2, days_per_plan: 4, personal_exercises: 30 } } });
    expect(screen.getByText(/Hai più di 2 schede/)).toBeTruthy();
    expect(screen.queryByText(/Con Plus o Pro/)).toBeNull();
  });

  it('la scheda in sola lettura non ancora attiva si può attivare', async () => {
    await mount([mk(2, { read_only: true, read_only_reason: 'plans_over_limit' })], { path: '/schede/2' });
    expect(screen.getByRole('button', { name: 'Rendi attiva' })).toBeTruthy();
  });

  it('una scheda modificabile non ha nessun avviso', async () => {
    await mount([mk(1)]);
    expect(screen.queryByText(/sola lettura/)).toBeNull();
  });

  describe('rifiuto plan_read_only dal server', () => {
    const MSG = 'Hai più di 2 schede: sono in sola lettura finché non ne elimini alcune.';
    const refuse = () => json({ success: false, code: 'plan_read_only', message: MSG, reason: 'plans_over_limit', limit: 2 }, 409);

    it('eliminare un esercizio mostra il messaggio come errore', async () => {
      await mount([mk(1)]);
      handlers['delete_exercise.php'] = refuse;
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: /^Elimina esercizio/ })[0]);
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimina' }));
      expect((await screen.findByRole('alert')).textContent).toContain(MSG);
    });

    it('spostare un esercizio mostra il messaggio come errore', async () => {
      await mount([mk(1, { days: [day(101, 'Giorno 101', [ex(1, 'A'), ex(2, 'B')]), day(102)] })]);
      handlers['reorder_exercise.php'] = refuse;
      startEdit();
      fireEvent.click(screen.getByRole('button', { name: 'Sposta giù A' }));
      expect((await screen.findByRole('alert')).textContent).toContain(MSG);
    });

    it('modificare un esercizio mostra il messaggio come errore', async () => {
      await mount([mk(1)]);
      handlers['update_exercise.php'] = refuse;
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: /^Modifica esercizio/ })[0]);
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Salva modifiche' }));
      await waitFor(() => expect(screen.getAllByRole('alert').some((a) => a.textContent.includes(MSG))).toBe(true));
    });

    it('aggiungere un esercizio mostra il messaggio come errore', async () => {
      await mount([mk(1)]);
      handlers['add_exercise.php'] = refuse;
      handlers['exercise/read_all.php'] = () => json({ records: [{ id: 7, name: 'Panca Piana', muscle_group: 'petto', equipment: 'bilanciere' }] });
      startEdit();
      fireEvent.click(screen.getAllByRole('button', { name: 'Aggiungi esercizio' })[0]);
      const dialog = await screen.findByRole('dialog');
      await act(async () => {});
      fireEvent.mouseDown(document.getElementById('mui-component-select-muscleGroup'));
      fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
      fireEvent.change(within(dialog).getByLabelText('Nome esercizio'), { target: { value: 'Panca' } });
      await act(async () => {});
      fireEvent.click(screen.getByRole('option', { name: 'Panca Piana' }));
      fireEvent.change(within(dialog).getByLabelText('Serie'), { target: { value: '3' } });
      fireEvent.change(within(dialog).getByLabelText('Ripetizioni'), { target: { value: '8-10' } });
      fireEvent.change(within(dialog).getByLabelText(/Recupero \(s\)/), { target: { value: '90' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi' }));
      await waitFor(() => expect(calls('add_exercise.php')).toHaveLength(1));
      await waitFor(() => expect(screen.getAllByRole('alert').some((a) => a.textContent.includes(MSG))).toBe(true));
    });
  });
});

describe('inglese', () => {
  afterEach(() => i18n.changeLanguage('it'));

  it('i testi nuovi sono tradotti', async () => {
    await i18n.changeLanguage('en');
    await mount([mk(2), mk(1)], { path: '/schede/2' });
    expect(screen.getByRole('link', { name: 'Plans' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make active' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Done' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Edit name and description' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete plan' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete day Giorno 201' }).textContent).toContain('Delete day');
  });

  it('«Start Giorno 1» su una scheda attiva', async () => {
    await i18n.changeLanguage('en');
    await mount([mk(1)]);
    expect(screen.getByRole('button', { name: 'Start Giorno 101' }).textContent).toBe('Start');
  });
});
