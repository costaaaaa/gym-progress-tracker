// Focus all'apertura con la lettura iniziale fallita (schede o dati dell'utente): l'errore con «Riprova» al posto di «Nessuna scheda
// attiva», che è falso; «Riprova» rifà la lettura. Con una bozza da riprendere la schermata di ripresa resta com'era.
// La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FocusWorkout from './FocusWorkout';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson } from '../test/dom';
import { plannedSets, times } from '../test/plannedSets';
import i18n from '../i18n';

const { mockNavigate, auth } = vi.hoisted(() => ({ mockNavigate: vi.fn(), auth: { isLoggedIn: true } }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()), useNavigate: () => mockNavigate, useLocation: () => ({ pathname: '/focus', search: '', hash: '', state: null }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: auth.isLoggedIn, loading: false, weightUnit: 'kg', user: undefined, updateUser: () => {} }) }));
vi.mock('../utils/analytics', () => ({ track: () => {} }));

const DRAFT_KEY = 'gym_focus_workout_draft';
const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const RETRY = { name: 'Riprova' };
const NO_PLAN = 'Nessuna scheda attiva';

const bench = { id: 9, exercise_id: 3, exercise_name: 'Panca piana', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })), rest: 90, muscle_group: 'petto' };
const pushDay = { id: 1, name: 'Push', exercises: [bench] };
const plansOk = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [pushDay] }] });
const userOk = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'free', features: [], rest_timer_enabled: true });
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));

// Le risposte di ogni lettura iniziale, una per volta, nell'ordine; l'ultima vale anche per le successive
let replies;
let reads; // quante volte è partita la lettura di ognuna
const stub = ({ plans = [plansOk], user = [userOk] } = {}) => {
  replies = { 'read_plans.php': plans, 'user/read.php': user };
  reads = { 'read_plans.php': 0, 'user/read.php': 0 };
  vi.stubGlobal('fetch', vi.fn((url) => {
    const key = Object.keys(replies).find((k) => String(url).includes(k));
    if (!key) return Promise.resolve(json({ records: [] }, String(url).includes('workout_history') ? 404 : 200));
    const list = replies[key];
    return Promise.resolve(list[Math.min(reads[key]++, list.length - 1)]());
  }));
};
const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
const mount = async () => {
  render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
  await advance(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 20, 18, 0));
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  auth.isLoggedIn = true;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await i18n.changeLanguage('it');
});

describe('Focus: lettura iniziale fallita', () => {
  it('schede con la rete assente: l\'errore con «Riprova», non «Nessuna scheda attiva»', async () => {
    stub({ plans: [networkDown] });
    await mount();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vai alle schede' })).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('dati dell\'utente con la rete assente (le schede arrivano): lo stesso errore', async () => {
    stub({ user: [networkDown] });
    await mount();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });

  it('risposta che non è JSON (504 in HTML): «Il server non risponde»', async () => {
    stub({ plans: [() => notJson()] });
    await mount();
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });

  it('risposta 200 che non è JSON: «Il server non risponde»', async () => {
    stub({ plans: [() => notJson(200)] });
    await mount();
    expect(screen.getByText(SERVER)).toBeTruthy();
  });

  it('errore del server con messaggio: il messaggio del server', async () => {
    stub({ user: [() => json({ message: 'Account sospeso' }, 403)] });
    await mount();
    expect(screen.getByText('Account sospeso')).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
  });

  it('errore del server senza messaggio: lo stato HTTP del testo di prima', async () => {
    stub({ plans: [() => json({}, 500)] });
    await mount();
    expect(screen.getByText('Errore caricamento schede (500)')).toBeTruthy();
  });

  it('non compare l\'avviso a scomparsa della lettura', async () => {
    stub({ plans: [networkDown] });
    await mount();
    expect(screen.queryByText(/Errore nel caricamento dei dati/)).toBeNull();
  });

  it('«Riprova»: la rotella e nessun «Riprova» durante la rilettura, una sola lettura in più, poi la scelta del giorno', async () => {
    let answer;
    stub({ plans: [networkDown, () => new Promise((resolve) => { answer = () => resolve(plansOk()); })] });
    await mount();
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(reads['read_plans.php']).toBe(2);
    expect(reads['user/read.php']).toBe(2);
    await act(async () => { answer(); });
    await advance(0);
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(reads['read_plans.php']).toBe(2);
  });

  it('«Riprova» fallito di nuovo: di nuovo l\'errore con «Riprova»', async () => {
    stub({ plans: [networkDown, () => notJson()] });
    await mount();
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });

  it('il testo segue la lingua', async () => {
    stub({ plans: [networkDown] });
    await mount();
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Couldn\'t connect. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('schede lette ma nessuna attiva: «Nessuna scheda attiva», nessun errore', async () => {
    stub({ plans: [() => json({ records: [{ id: 5, name: 'Push Pull', is_active: false, days: [pushDay] }] })] });
    await mount();
    expect(screen.getByText(NO_PLAN)).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });
});

describe('Focus: la lettura iniziale che riparte per un\'altra via', () => {
  it('riuscita dopo una fallita: l\'errore non resta a schermo (qui schede lette e nessuna attiva)', async () => {
    stub({ plans: [networkDown, () => json({ records: [{ id: 5, name: 'Push Pull', is_active: false, days: [pushDay] }] })] });
    const view = render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
    await advance(0);
    expect(screen.getByText(NETWORK)).toBeTruthy();
    // Nell'app la seconda lettura senza «Riprova» nasce in sviluppo (StrictMode fa partire l'effetto due volte);
    // qui la si rilancia cambiando isLoggedIn, che è la dipendenza di quell'effetto
    auth.isLoggedIn = false;
    view.rerender(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
    await advance(0);
    auth.isLoggedIn = true;
    view.rerender(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
    await advance(0);
    expect(reads['read_plans.php']).toBe(2);
    expect(screen.getByText(NO_PLAN)).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
  });
});

describe('Focus: il fuoco da tastiera dopo «Riprova»', () => {
  // Il pulsante premuto sparisce con la rotella: senza una regola il fuoco finisce sul <body>
  const heading = () => screen.getByRole('heading', { level: 1, name: 'Focus mode' });

  it('lettura riuscita: il fuoco va sul titolo', async () => {
    stub({ plans: [networkDown, plansOk] });
    await mount();
    act(() => screen.getByRole('button', RETRY).focus());
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(document.activeElement).toBe(heading());
  });

  it('lettura riuscita: la pagina riparte dall\'alto e il fuoco è sul titolo (il «Riprova» passa da select_day, rotella, select_day)', async () => {
    stub({ plans: [networkDown, plansOk] });
    await mount();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    act(() => screen.getByRole('button', RETRY).focus());
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(document.activeElement).toBe(heading());
  });

  it('lettura fallita di nuovo: il fuoco va sul titolo, non sul <body>', async () => {
    stub({ plans: [networkDown, () => notJson()] });
    await mount();
    act(() => screen.getByRole('button', RETRY).focus());
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
    expect(screen.getByText(SERVER)).toBeTruthy();
    expect(document.activeElement).toBe(heading());
  });

  it('al primo caricamento della pagina il fuoco non si sposta', async () => {
    stub();
    await mount();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Focus: lettura iniziale fallita con una bozza da riprendere', () => {
  const draft = {
    activePlan: { id: 5, name: 'Push Pull', days: [pushDay] }, selectedDay: pushDay, selectedDayId: 1,
    completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }] },
    skippedExercises: [], skippedSets: {}, currentExerciseIndex: 0, currentSetIndex: 1, workoutNotes: '',
    startTime: new Date(2026, 9, 20, 17, 40).toISOString(), idempotencyKey: 'chiave-bozza',
    lastActivityAt: new Date(2026, 9, 20, 17, 45).toISOString(), plannedSetsFormat: true, phase: 'workout',
  };
  beforeEach(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)));

  it('si vede la ripresa con l\'avviso a scomparsa, come prima; l\'errore a pagina non c\'è', async () => {
    stub({ plans: [networkDown] });
    await mount();
    expect(screen.getByRole('button', { name: 'Riprendi allenamento' })).toBeTruthy();
    expect(screen.getByText(`Errore nel caricamento dei dati: ${NETWORK}`)).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });

  it('«Riprendi» porta all\'allenamento con la scheda della bozza', async () => {
    stub({ plans: [networkDown] });
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Riprendi allenamento' }));
    await advance(0);
    expect(screen.getByText(/^Serie 2 di \d+$/)).toBeTruthy();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });

  it('«Scarta e inizia nuovo»: l\'errore con «Riprova», non «Nessuna scheda attiva»', async () => {
    stub({ plans: [networkDown] });
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Scarta e inizia nuovo' }));
    await advance(0);
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(screen.queryByText(NO_PLAN)).toBeNull();
  });
});
