// Focus: il giorno proposto è già scelto comunque si entri. Dalla Home e dalla scheda arriva `suggestedDayId` nello stato della
// navigazione; negli altri ingressi (pulsante centrale, /focus aperto direttamente) lo dà il server con le schede (`next_day_id`).
// Precedenza: bozza da riprendere, poi `suggestedDayId`, poi `next_day_id`. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FocusWorkout from './FocusWorkout';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson } from '../test/dom';
import { plannedSets, times } from '../test/plannedSets';

const { mockNavigate, nav } = vi.hoisted(() => ({ mockNavigate: vi.fn(), nav: { state: null } }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()), useNavigate: () => mockNavigate, useLocation: () => ({ pathname: '/focus', search: '', hash: '', state: nav.state }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: true, loading: false, weightUnit: 'kg', user: undefined, updateUser: () => {} }) }));
vi.mock('../utils/analytics', () => ({ track: () => {} }));

const DRAFT_KEY = 'gym_focus_workout_draft';
const bench = { id: 9, exercise_id: 3, exercise_name: 'Panca piana', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })), rest: 90, muscle_group: 'petto' };
const fly = { id: 10, exercise_id: 4, exercise_name: 'Croci', planned_sets: plannedSets(0, times(2, { min: 12, max: 12 })), rest: 60, muscle_group: 'petto' };
const pushDay = { id: 1, name: 'Push', exercises: [bench] };
const fullDay = { id: 2, name: 'Push completo', exercises: [bench, fly] };
const plans = (extra = {}) => () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [pushDay, fullDay] }], ...extra });
const userOk = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'free', features: [], rest_timer_enabled: true });
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

// Le risposte di read_plans.php, una per volta nell'ordine; l'ultima vale anche per le successive
const stubPlans = (...replies) => {
  let reads = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (String(url).includes('read_plans.php')) return Promise.resolve(replies[Math.min(reads++, replies.length - 1)]());
    if (String(url).includes('user/read.php')) return Promise.resolve(userOk());
    return Promise.resolve(json({ records: [] }, String(url).includes('workout_history') ? 404 : 200));
  }));
};
const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
const mount = async () => {
  render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
  await advance(0);
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const dayChoice = () => screen.queryByRole('radio', { checked: true })?.textContent ?? '';
const startButton = () => screen.getByRole('button', { name: 'Inizia allenamento' });
// La bozza di un allenamento a metà sul giorno 2 (la bozza ha lì solo «Croci», la scheda anche «Panca piana»)
const draftDay = { id: 2, name: 'Push completo', exercises: [fly] };
const savedDraft = {
  activePlan: { id: 5, name: 'Push Pull', days: [draftDay] }, selectedDay: draftDay, selectedDayId: 2, completedSets: {}, skippedExercises: [], skippedSets: {},
  currentExerciseIndex: 0, currentSetIndex: 0, workoutNotes: '', startTime: new Date(2026, 9, 20, 17, 40).toISOString(), idempotencyKey: 'chiave-bozza',
  lastActivityAt: new Date(2026, 9, 20, 17, 45).toISOString(), plannedSetsFormat: true, phase: 'workout',
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 20, 18, 0));
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Come il router: tolta dallo stato, la navigazione non lo porta più al render dopo
  mockNavigate.mockImplementation((to, options) => { if (options?.state === null) nav.state = null; });
});
afterEach(() => {
  nav.state = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('giorno proposto dal server (next_day_id)', () => {
  it('ingresso senza stato di navigazione: il giorno proposto è già scelto e «Inizia allenamento» è attivo', async () => {
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    expect(dayChoice()).toBe('Push completo');
    expect(startButton().disabled).toBe(false);
  });

  it('è solo scelto: l\'allenamento non parte da solo', async () => {
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    expect(screen.queryByText(/^Serie 1 di/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Panca piana' })).toBeNull();
  });

  it('il giorno è scelto dalla prima schermata della scelta, nella stessa lettura (il pulsante non cambia più dopo)', async () => {
    stubPlans(plans({ next_day_id: 1 }));
    render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
    // Un act alla volta senza far passare il tempo: ci si ferma alla prima schermata con i giorni, prima di ogni timer
    for (let i = 0; i < 20 && !screen.queryAllByRole('radio').length; i++) await act(async () => {});
    expect(dayChoice()).toBe('Push');
    expect(startButton().disabled).toBe(false);
  });

  it('suggestedDayId della navigazione vince su next_day_id', async () => {
    nav.state = { suggestedDayId: 1 };
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    expect(dayChoice()).toBe('Push');
  });

  it('un suggestedDayId che non è della scheda attiva si ignora: vale next_day_id', async () => {
    nav.state = { suggestedDayId: 99 };
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    expect(dayChoice()).toBe('Push completo');
  });

  it('un next_day_id che non è della scheda attiva si ignora in silenzio: nessun giorno scelto', async () => {
    stubPlans(plans({ next_day_id: 99 }));
    await mount();
    expect(dayChoice()).toBe('');
    expect(startButton().disabled).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([['assente', {}], ['null', { next_day_id: null }]])('next_day_id %s: nessun giorno scelto, come prima', async (_label, extra) => {
    stubPlans(plans(extra));
    await mount();
    expect(dayChoice()).toBe('');
    expect(startButton().disabled).toBe(true);
  });

  it('l\'utente può cambiare giorno a mano, e quello scelto resta', async () => {
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    expect(dayChoice()).toBe('Push');
    await advance(5);
    expect(dayChoice()).toBe('Push');
    click('Inizia allenamento');
    expect(screen.getByRole('heading', { name: 'Panca piana' })).toBeTruthy();
  });
});

describe('giorno proposto e bozza', () => {
  it('con una bozza da riprendere, Riprendi porta il giorno della bozza, non quello proposto', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    stubPlans(plans({ next_day_id: 1 }));
    await mount();
    expect(screen.getByText('Allenamento in sospeso')).toBeTruthy();
    click('Riprendi allenamento');
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Panca piana' })).toBeNull();
  });

  it('riprendere la bozza prima che arrivino le schede: il giorno proposto non sostituisce quello della bozza', async () => {
    let arrivano;
    const late = new Promise((resolve) => { arrivano = () => resolve(plans({ next_day_id: 1 })()); });
    stubPlans(() => late);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Riprendi allenamento');
    await act(async () => { arrivano(); });
    await advance(0);
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Panca piana' })).toBeNull();
    // e la bozza che si salva da qui in poi è ancora del giorno 2
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)).selectedDayId).toBe(2);
  });

  it('una bozza scartata: si torna alla scelta del giorno con il giorno proposto già scelto', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    click('Scarta e inizia nuovo');
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(dayChoice()).toBe('Push completo');
    expect(startButton().disabled).toBe(false);
  });

  it('una bozza scartata, con suggestedDayId e next_day_id: vale suggestedDayId', async () => {
    nav.state = { suggestedDayId: 1 };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    stubPlans(plans({ next_day_id: 2 }));
    await mount();
    click('Scarta e inizia nuovo');
    expect(dayChoice()).toBe('Push');
  });

  it('una bozza scartata, senza giorno proposto: nessun giorno scelto, come prima', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    stubPlans(plans());
    await mount();
    click('Scarta e inizia nuovo');
    expect(dayChoice()).toBe('');
    expect(startButton().disabled).toBe(true);
  });

  it('una bozza scartata prima che arrivino le schede: quando arrivano il giorno proposto è già scelto', async () => {
    let arrivano;
    const late = new Promise((resolve) => { arrivano = () => resolve(plans({ next_day_id: 2 })()); });
    stubPlans(() => late);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Scarta e inizia nuovo');
    await act(async () => { arrivano(); });
    await advance(0);
    expect(dayChoice()).toBe('Push completo');
  });
});

describe('giorno proposto dopo «Riprova»', () => {
  const retry = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await advance(0);
  };

  it('la lettura riuscita al secondo tentativo porta il giorno proposto, già scelto', async () => {
    stubPlans(networkDown, plans({ next_day_id: 2 }));
    await mount();
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeTruthy();
    await retry();
    expect(dayChoice()).toBe('Push completo');
    expect(startButton().disabled).toBe(false);
  });

  it('dopo un secondo errore e un nuovo «Riprova» il giorno proposto c\'è lo stesso', async () => {
    stubPlans(networkDown, () => notJson(), plans({ next_day_id: 1 }));
    await mount();
    await retry();
    await retry();
    expect(dayChoice()).toBe('Push');
  });

  it('il giorno suggerito dalla navigazione sopravvive all\'errore: dopo «Riprova» vale ancora, su next_day_id', async () => {
    nav.state = { suggestedDayId: 1 };
    stubPlans(networkDown, plans({ next_day_id: 2 }));
    await mount();
    await retry();
    expect(dayChoice()).toBe('Push');
  });
});
