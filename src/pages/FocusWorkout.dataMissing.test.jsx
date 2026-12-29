// Focus all'apertura con lo storico o i dati dell'account non letti: la pagina si apre lo stesso, con un avviso non bloccante e
// «Riprova» che rilegge solo ciò che manca. Con le schede non lette resta l'errore che blocca. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FocusWorkout from './FocusWorkout';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson } from '../test/dom';
import { plannedSets, times } from '../test/plannedSets';
import i18n from '../i18n';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isLoggedIn: true, loading: false, weightUnit: 'kg', user: undefined, updateUser: () => {} }) }));
vi.mock('../utils/analytics', () => ({ track: () => {} }));

const DRAFT_KEY = 'gym_focus_workout_draft';
const NOTICE = 'Non è stato possibile leggere tutti i dati: possono mancare gli ultimi pesi e alcune funzioni.';
const NETWORK = 'Connessione non riuscita. Riprova.';
const RED_MESSAGE = /Errore nel caricamento dei dati/;
const RETRY = { name: 'Riprova' };
const PLANS = 'read_plans.php';
const USER = 'user/read.php';
const HISTORY = 'workout_history/read.php';

const bench = { id: 9, exercise_id: 3, exercise_name: 'Panca piana', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })), rest: 90, muscle_group: 'petto' };
const pushDay = { id: 1, name: 'Push', exercises: [bench] };
const plansOk = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [pushDay] }] });
const userOk = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'free', features: [], rest_timer_enabled: true });
const historyOk = () => json({ records: [] });
const historyWithBench = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 80, reps: '8' }, { weight: 80, reps: '8' }] }] }] });
const networkDown = () => Promise.reject(new TypeError('Failed to fetch'));
const serverError = () => json({}, 500);

// Risposte di ogni lettura, una per volta nell'ordine (l'ultima vale anche per le successive); `reads` conta le richieste per indirizzo
let replies;
let reads;
const stub = ({ plans = [plansOk], user = [userOk], history = [historyOk] } = {}) => {
  replies = { [PLANS]: plans, [USER]: user, [HISTORY]: history };
  reads = { [PLANS]: 0, [USER]: 0, [HISTORY]: 0 };
  vi.stubGlobal('fetch', vi.fn((url) => {
    const key = Object.keys(replies).find((k) => String(url).includes(k));
    const list = replies[key];
    return Promise.resolve(list[Math.min(reads[key]++, list.length - 1)]());
  }));
};
// Una risposta che arriva quando la si lascia andare
const held = () => {
  let release;
  const reply = (response) => () => new Promise((resolve) => { release = () => resolve(response()); });
  return { reply, release: () => act(async () => { release(); }) };
};
const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
const mount = async () => {
  render(<MemoryRouter initialEntries={['/focus']}><ThemeModeProvider><FocusWorkout /></ThemeModeProvider></MemoryRouter>);
  await advance(0);
};
const notice = () => screen.queryByText(NOTICE);
const retry = () => within(notice().closest('[role="status"]')).getByRole('button', RETRY);
const heading = (name) => screen.getByRole('heading', { level: 1, name });
const draft = {
  activePlan: { id: 5, name: 'Push Pull', days: [pushDay] }, selectedDay: pushDay, selectedDayId: 1,
  completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }] },
  skippedExercises: [], skippedSets: {}, currentExerciseIndex: 0, currentSetIndex: 1, workoutNotes: '',
  startTime: new Date(2026, 9, 20, 17, 40).toISOString(), idempotencyKey: 'chiave-bozza',
  lastActivityAt: new Date(2026, 9, 20, 17, 45).toISOString(), plannedSetsFormat: true, phase: 'workout',
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 20, 18, 0));
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await i18n.changeLanguage('it');
});

describe('Focus: lettura iniziale, avviso dei dati mancanti', () => {
  it('tutto letto: la scelta del giorno, nessun avviso', async () => {
    stub();
    await mount();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it.each([
    ['risposta 500', () => serverError()],
    ['rete caduta', networkDown],
    ['corpo che non è JSON', () => notJson(200)],
    ['risposta senza elenco', () => json({})],
  ])('storico mancato (%s): la scheda si vede, l\'avviso c\'è e si può iniziare', async (_name, history) => {
    stub({ history: [history] });
    await mount();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(false);
  });

  it('storico vuoto (200 con elenco vuoto): letto, nessun avviso', async () => {
    stub({ history: [() => json({ records: [] })] });
    await mount();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it.each([
    ['risposta 500', () => serverError()],
    ['rete caduta', networkDown],
    ['corpo che non è JSON', () => notJson(200)],
    ['risposta senza funzioni', () => json({})],
  ])('account mancato (%s): nessun errore che blocca, la scheda si vede, l\'avviso c\'è', async (_name, user) => {
    stub({ user: [user] });
    await mount();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeTruthy();
    expect(screen.queryByText(NETWORK)).toBeNull();
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(false);
  });

  it('schede non lette (con storico e account non letti): l\'errore che blocca con «Riprova», nessun avviso', async () => {
    stub({ plans: [networkDown], user: [networkDown], history: [serverError] });
    await mount();
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it('il testo segue la lingua', async () => {
    stub({ history: [serverError] });
    await mount();
    await act(async () => { await i18n.changeLanguage('en'); });
    expect(screen.getByText('Some data could not be loaded: your last weights and some features may be missing.')).toBeTruthy();
  });

  it('l\'avviso è uno stato non bloccante, non un allarme', async () => {
    stub({ history: [serverError] });
    await mount();
    expect(notice().closest('[role="status"]')).toBeTruthy();
    expect(notice().closest('[role="alert"]')).toBeNull();
  });
});

describe('Focus: «Riprova» dell\'avviso', () => {
  it('con solo lo storico mancato parte una sola richiesta, quella dello storico', async () => {
    stub({ history: [serverError, historyOk] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 1, [HISTORY]: 2 });
  });

  it('con solo l\'account mancato parte una sola richiesta, quella dell\'account', async () => {
    stub({ user: [serverError, userOk] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 2, [HISTORY]: 1 });
  });

  it('con tutti e due mancati partono le due richieste e non quella delle schede', async () => {
    stub({ user: [serverError, userOk], history: [networkDown, historyOk] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 2, [HISTORY]: 2 });
  });

  it('durante la rilettura c\'è la rotella al posto del comando, e un secondo clic non fa partire un\'altra richiesta', async () => {
    const wait = held();
    stub({ history: [serverError, wait.reply(historyOk)] });
    await mount();
    const button = retry();
    act(() => { button.click(); button.click(); });
    await advance(0);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    expect(reads[HISTORY]).toBe(2);
    await wait.release();
    expect(reads[HISTORY]).toBe(2);
  });

  it('riuscita: l\'avviso sparisce e la scelta del giorno resta', async () => {
    stub({ history: [serverError, historyOk] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    expect(notice()).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
  });

  it('fallita di nuovo: l\'avviso resta con «Riprova» al suo posto, riscritto per chi ascolta', async () => {
    stub({ history: [serverError, networkDown] });
    await mount();
    const before = notice();
    fireEvent.click(retry());
    await advance(0);
    expect(notice()).toBeTruthy();
    expect(notice()).not.toBe(before);
    expect(retry()).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('riuscita solo per metà: l\'avviso resta e il secondo «Riprova» rilegge solo ciò che manca ancora', async () => {
    stub({ user: [serverError, userOk], history: [serverError, networkDown, historyOk] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 2, [HISTORY]: 2 });
    expect(notice()).toBeTruthy();
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 2, [HISTORY]: 3 });
    expect(notice()).toBeNull();
  });

  it.each([
    ['riuscita', historyOk],
    ['fallita', serverError],
  ])('rilettura %s: il fuoco va sul titolo, non sul <body>', async (_name, again) => {
    stub({ history: [serverError, again] });
    await mount();
    act(() => retry().focus());
    fireEvent.click(retry());
    await advance(0);
    expect(document.activeElement).toBe(heading('Focus mode'));
  });
});

describe('Focus: dati mancanti con una bozza da riprendere', () => {
  beforeEach(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)));

  it('storico mancato: in «Riprendi l\'allenamento» c\'è l\'avviso e non il messaggio rosso', async () => {
    stub({ history: [serverError] });
    await mount();
    expect(screen.getByRole('button', { name: 'Riprendi allenamento' })).toBeTruthy();
    expect(notice()).toBeTruthy();
    expect(screen.queryByText(RED_MESSAGE)).toBeNull();
  });

  it('schede non lette ma storico e account letti: nessun avviso e nessun messaggio rosso', async () => {
    stub({ plans: [networkDown] });
    await mount();
    expect(screen.getByRole('button', { name: 'Riprendi allenamento' })).toBeTruthy();
    expect(notice()).toBeNull();
    expect(screen.queryByText(RED_MESSAGE)).toBeNull();
  });

  it('schede non lette e storico mancato: l\'avviso c\'è, il messaggio rosso no', async () => {
    stub({ plans: [networkDown], history: [serverError] });
    await mount();
    expect(notice()).toBeTruthy();
    expect(screen.queryByText(RED_MESSAGE)).toBeNull();
  });

  it('bozza scartata con le schede non lette: l\'errore che blocca, senza avviso', async () => {
    stub({ plans: [networkDown], history: [serverError] });
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Scarta e inizia nuovo' }));
    await advance(0);
    expect(screen.getByText(NETWORK)).toBeTruthy();
    expect(screen.getByRole('button', RETRY)).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it('bozza scartata con le schede lette e lo storico mancato: la scelta del giorno con l\'avviso', async () => {
    stub({ history: [serverError] });
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Scarta e inizia nuovo' }));
    await advance(0);
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeTruthy();
  });

  it('«Riprova» nella ripresa rilegge solo lo storico, e il fuoco va sul titolo', async () => {
    stub({ history: [serverError, historyOk] });
    await mount();
    act(() => retry().focus());
    fireEvent.click(retry());
    await advance(0);
    expect(reads).toEqual({ [PLANS]: 1, [USER]: 1, [HISTORY]: 2 });
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(heading('Allenamento in sospeso'));
  });
});

describe('Focus: una rilettura in corso e una lettura iniziale più recente', () => {
  beforeEach(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)));

  // Bozza, schede cadute: «Riprova» dell'avviso (rilettura dello storico tenuta in sospeso), «Scarta e inizia nuovo» e «Riprova» dell'errore che blocca
  // fanno ripartire la lettura iniziale, più recente della rilettura
  const retryThenReloadInitial = async () => {
    await mount();
    fireEvent.click(retry());
    await advance(0);
    fireEvent.click(screen.getByRole('button', { name: 'Scarta e inizia nuovo' }));
    await advance(0);
    fireEvent.click(screen.getByRole('button', RETRY));
    await advance(0);
  };

  it('la lettura iniziale più recente ha segnato l\'account mancato: la rilettura dello storico, che arriva dopo, non toglie l\'avviso', async () => {
    const wait = held();
    stub({ plans: [networkDown, plansOk], history: [serverError, wait.reply(historyOk), serverError], user: [userOk, serverError] });
    await retryThenReloadInitial();
    await wait.release();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeTruthy();
  });

  it('la lettura iniziale più recente ha letto lo storico: la rilettura che fallisce dopo non riporta l\'avviso', async () => {
    const wait = held();
    stub({ plans: [networkDown, plansOk], history: [serverError, wait.reply(serverError), historyOk] });
    await retryThenReloadInitial();
    expect(notice()).toBeNull();
    await wait.release();
    expect(screen.getByRole('radio', { name: 'Push' })).toBeTruthy();
    expect(notice()).toBeNull();
  });
});

describe('Focus: dati mancanti e allenamento', () => {
  it('iniziato l\'allenamento con l\'avviso a schermo: nella schermata dell\'allenamento l\'avviso non c\'è', async () => {
    stub({ history: [serverError] });
    await mount();
    expect(notice()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Inizia allenamento' }));
    await advance(0);
    expect(screen.getByText('Panca piana')).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it('una rilettura che arriva ad allenamento iniziato aggiorna lo storico senza riscrivere il campo del peso', async () => {
    const wait = held();
    stub({ history: [serverError, wait.reply(historyWithBench)] });
    await mount();
    fireEvent.click(retry());
    await advance(0);
    fireEvent.click(screen.getByRole('button', { name: 'Inizia allenamento' }));
    await advance(0);
    const field = screen.getByLabelText(/^Peso/);
    expect(screen.queryByText(/Ultima volta/)).toBeNull();
    const before = field.value;
    await wait.release();
    expect(screen.getByText(/Ultima volta/)).toBeTruthy();
    expect(field.value).toBe(before);
  });
});
