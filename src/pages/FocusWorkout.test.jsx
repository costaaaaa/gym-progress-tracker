// Focus Mode visto dall'utente: pulsanti e campi della pagina, con fetch e localStorage come confini.
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';
import FocusWorkout from './FocusWorkout';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json, notJson, expectNoticeInPlace } from '../test/dom';
import { currentTimeZone } from '../utils/workoutTime';
import { setBrowserTimeZone } from '../test/timeZone';
import { DROP, plannedSets, times } from '../test/plannedSets';
import { unnamedControls } from '../test/accessibleNames';
import i18n from '../i18n';
import { isInlineContainer } from '../test/containerCss';
import { wrapsOnlyInNarrowContainer } from '../test/dialogWrap';
import { closeX, expectXInHeader } from '../test/closeX';
import { hapticFeedback } from '../utils/vibration';
import { installViewport } from '../test/visualViewport';
import { tap, FOCUS_CASES } from '../test/tap';
import { afterKeyboardCloses } from './focus/useKeyboard';
import { isTextField } from '../utils/focus';

const { mockNavigate, mockTrack, mockLocation } = vi.hoisted(() => ({ mockNavigate: vi.fn(), mockTrack: vi.fn(), mockLocation: { state: null } }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()), useNavigate: () => mockNavigate, useLocation: () => ({ pathname: '/focus', search: '', hash: '', state: mockLocation.state }),
}));
// Unità di peso dell'utente: kg salvo i test che la cambiano
// `updateUser` rimette in scena chi legge l'account, come fa il contesto vero (`version` è lo stato che cambia)
const account = vi.hoisted(() => ({ isLoggedIn: true, loading: false, weightUnit: 'kg', user: undefined, updateUser: undefined, version: 0, listeners: new Set() }));
vi.mock('../context/AuthContext', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (listener) => { account.listeners.add(listener); return () => account.listeners.delete(listener); };
  return { useAuth: () => { useSyncExternalStore(subscribe, () => account.version); return account; } };
});
vi.mock('../utils/celebrate', () => ({
  celebrate: () => {}, celebratePR: () => {}, celebrateStreak: () => {}, celebrateLevelUp: () => {},
}));
vi.mock('../utils/analytics', () => ({ track: mockTrack }));
// La card mostra data, titolo, record (nome e tipo di ognuno) e settimane di streak: ciò che il riepilogo le passa
vi.mock('../components/ShareCardDialog', () => ({
  default: ({ stats }) => (stats ? (
    <>
      <div data-testid="share-card">
        {`${stats.date.getFullYear()}-${stats.date.getMonth() + 1}-${stats.date.getDate()} ${stats.date.getHours()}:${stats.date.getMinutes()}`}
      </div>
      <div data-testid="share-title">{stats.title}</div>
      <ul data-testid="share-records">
        {[stats.record, ...stats.recordList].filter(Boolean).map((r) => <li key={r.name}>{`${r.name}|${r.type}`}</li>)}
      </ul>
      <div data-testid="share-streak">{stats.streakWeeks}</div>
    </>
  ) : null),
}));
vi.mock('../utils/workoutTime', async (importOriginal) => ({ ...(await importOriginal()), currentTimeZone: vi.fn() }));

const DRAFT_KEY = 'gym_focus_workout_draft';
const NOW = new Date(2026, 9, 20, 18, 0);
const DATA_MISSING = 'Non è stato possibile leggere tutti i dati: possono mancare gli ultimi pesi e alcune funzioni.';
const BROWSER_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const bench = { id: 9, exercise_id: 3, exercise_name: 'Panca piana', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })), rest: 90, muscle_group: 'petto' };
const fly = { id: 10, exercise_id: 4, exercise_name: 'Croci', planned_sets: plannedSets(0, times(2, { min: 12, max: 12 })), rest: 60, muscle_group: 'petto' };
// Catalogo del picker. FocusExercisePicker lo tiene in una cache di modulo che sopravvive ai test del
// file: il mock globale qui sotto è l'unico contenuto possibile, quindi cache o rete danno lo stesso risultato
const CATALOG = [{ id: 20, name: 'Croci ai cavi', muscle_group: 'petto', equipment: 'cavi' }];
const pushDay = { id: 1, name: 'Push', exercises: [bench] };
const fullDay = { id: 2, name: 'Push completo', exercises: [bench, fly] };

let responses;
const fetchMock = vi.fn((url) => {
  const key = Object.keys(responses).find((k) => url.includes(k));
  return Promise.resolve(key ? responses[key]() : json({}, 404));
});
const saveBody = () => {
  const call = fetchMock.mock.calls.find(([url]) => url.includes('record_workout.php'));
  return call ? JSON.parse(call[1].body) : null;
};

const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
const mount = async () => {
  render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
  await advance(0);
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
// Le azioni sotto «⋯»: si apre il menu e si sceglie la voce. «Cambia» e «Aggiungi» aprono la loro finestra a menu chiuso
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
const menuItem = (name) => screen.getByRole('menuitem', { name });
const chooseAction = async (name) => {
  openMenu();
  fireEvent.click(menuItem(name));
  await advance(500);
};
const startDay = async (dayName) => {
  await mount();
  fireEvent.click(screen.getByRole('radio', { name: dayName }));
  click('Inizia allenamento');
};
// Giorno scelto prima dell'allenamento: l'etichetta con aria-checked, '' se nessuna
const dayChoice = () => screen.queryByRole('radio', { checked: true })?.textContent ?? '';
// Si tocca il campo del peso: la serie non lo prende da sola
const touchWeight = () => {
  const field = screen.getByLabelText('Peso (kg)');
  act(() => field.focus());
  expect(document.activeElement).toBe(field);
};
const doSet = (weight = '60', reps = '8') => {
  fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: weight } });
  fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: reps } });
  click('Conferma serie');
};
// Risposta di read_plans.php trattenuta finché il test non chiama arrivano()
const pianiInRitardo = (day) => {
  let arrivano;
  const plansResponse = new Promise((resolve) => { arrivano = () => resolve(json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [day] }] })); });
  responses['read_plans.php'] = () => plansResponse;
  return { arrivano };
};
const draft = () => JSON.parse(localStorage.getItem(DRAFT_KEY));

const savedDraft = {
  activePlan: { id: 5, name: 'Push Pull', days: [fullDay] },
  selectedDay: fullDay,
  selectedDayId: 2,
  completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }] },
  skippedExercises: [],
  skippedSets: {},
  currentExerciseIndex: 0,
  currentSetIndex: 1,
  workoutNotes: 'spalla ok',
  startTime: new Date(2026, 9, 20, 17, 40).toISOString(),
  idempotencyKey: 'chiave-bozza',
  lastActivityAt: new Date(2026, 9, 20, 17, 45).toISOString(),
  plannedSetsFormat: true,
  phase: 'workout',
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  currentTimeZone.mockReturnValue(BROWSER_ZONE);
  localStorage.setItem('themeMode', 'light');
  vi.stubGlobal('fetch', fetchMock);
  account.updateUser = (patch) => {
    account.user = { ...account.user, ...patch };
    account.version += 1;
    account.listeners.forEach((listener) => listener());
  };
  responses = {
    'read_plans.php': () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [pushDay, fullDay] }] }),
    'user/read.php': () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: [] }),
    'workout_history/read.php': () => json({ records: [] }),
    'record_workout.php': () => json({ success: true, id: 77 }),
    'exercise/read_all.php': () => json({ records: CATALOG }),
  };
});
afterEach(() => {
  mockLocation.state = null;
  account.weightUnit = 'kg';
  account.user = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Testo al centro della barra in alto: contatore, «·» e tempo sono nodi separati, si legge dal contenitore.
// Dopo il «·» c'è uno spazio non separabile: nel confronto diventa uno spazio normale
const barText = () => screen.getByRole('button', { name: 'Esci dall\'allenamento' }).nextElementSibling;
const barLabel = () => barText().textContent.replace('\u00a0', ' ');

describe('flusso completo e salvataggio', () => {
  it('giorno, serie, recupero, riepilogo: salva le serie con la durata ferma all\'arrivo nel riepilogo', async () => {
    await startDay('Push');
    expect(screen.getByText(/^Serie 1 di \d+$/)).toBeTruthy();

    await advance(60);
    doSet();
    expect(screen.getByText('Recupero')).toBeTruthy();
    expect(screen.getByText('01:30')).toBeTruthy();
    await advance(30);
    expect(screen.getByText('01:00')).toBeTruthy();
    click('Salta timer');

    await advance(30);
    doSet('62.5', '7');
    expect(screen.getByText('Riepilogo')).toBeTruthy();

    await advance(600);
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody()).toEqual({
      workout_records: [
        { exercise_id: 3, exercise_name: 'Panca piana', weight: 60, reps: '8', intensity_technique: '', is_warmup: false, day_id: 1, set_number: 1, seconds_from_start: 60 },
        { exercise_id: 3, exercise_name: 'Panca piana', weight: 62.5, reps: '7', intensity_technique: '', is_warmup: false, day_id: 1, set_number: 2, seconds_from_start: 120 },
      ],
      notes: '',
      idempotency_key: expect.any(String),
      start_time: new Date(2026, 9, 20, 18, 0).toISOString(),
      duration_seconds: 120,
      time_zone: BROWSER_ZONE,
    });
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(mockTrack).toHaveBeenCalledWith('workout_saved');
  });

  it('il cronometro dell\'allenamento avanza ogni secondo, senza toccare niente', async () => {
    await startDay('Push');
    expect(barLabel()).toBe('Esercizio 1 di 1 · 00:00');

    await advance(1);
    expect(barLabel()).toBe('Esercizio 1 di 1 · 00:01');
    await advance(64);
    expect(barLabel()).toBe('Esercizio 1 di 1 · 01:05');
  });
});

describe('bozza e ripresa', () => {
  it('salva la bozza a ogni serie, come allenamento anche durante il recupero', async () => {
    await startDay('Push');
    doSet();
    expect(screen.getByText('Recupero')).toBeTruthy();
    expect(draft()).toMatchObject({
      phase: 'workout',
      selectedDayId: 1,
      currentSetIndex: 1,
      completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }] },
      startTime: new Date(2026, 9, 20, 18, 0).toISOString(),
    });
  });

  it('con una bozza chiede se riprendere, e riprende dalla serie salvata', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    expect(screen.getByText('Allenamento in sospeso')).toBeTruthy();
    click('Riprendi allenamento');
    expect(screen.getByRole('heading', { name: 'Panca piana' })).toBeTruthy();
    // "Salta serie" c'è solo dalla seconda serie
    openMenu();
    expect(menuItem('Salta serie')).toBeTruthy();
  });

  it('riprendendo, la serie già confermata tiene il suo orario e la prossima parte dal vecchio inizio', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '', seconds_from_start: 300 }] },
    }));
    await mount();
    click('Riprendi allenamento');
    doSet('62.5', '7'); // 18:00, la sessione è iniziata alle 17:40
    await advance(0.3);
    await chooseAction('Salta esercizio');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.set_number, r.seconds_from_start])).toEqual([[1, 300], [2, 1200]]);
  });

  it('una bozza di prima dell\'orario riprende senza: le sue serie vanno con null, le nuove con i secondi', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Riprendi allenamento');
    doSet('62.5', '7');
    await advance(0.3);
    await chooseAction('Salta esercizio');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.set_number, r.seconds_from_start])).toEqual([[1, null], [2, 1200]]);
  });

  it('scartare la bozza con un giorno solo lo lascia già scelto', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [fullDay] }] });
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Scarta e inizia nuovo');
    expect(dayChoice()).toBe('Push completo');
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(false);
  });

  it('scartare la bozza prima che arrivino le schede: quando arrivano il giorno unico è già scelto', async () => {
    const { arrivano } = pianiInRitardo(fullDay);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Scarta e inizia nuovo');
    await act(async () => { arrivano(); });
    await advance(0);
    expect(dayChoice()).toBe('Push completo');
  });

  it('riprendere la bozza prima che arrivino le schede: il giorno unico della scheda non sostituisce quello della bozza', async () => {
    const { arrivano } = pianiInRitardo(pushDay);
    const draftDay = { id: 2, name: 'Push completo', exercises: [fly] };
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      activePlan: { id: 5, name: 'Push Pull', days: [draftDay] },
      selectedDay: draftDay,
      completedSets: {},
      currentSetIndex: 0,
    }));
    await mount();
    click('Riprendi allenamento');
    await act(async () => { arrivano(); });
    await advance(0);
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Panca piana' })).toBeNull();
  });

  it('scartare la bozza la cancella e torna alla scelta del giorno', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Scarta e inizia nuovo');
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Inizia allenamento' })).toBeTruthy();
  });

  it('una bozza vecchia chiusa come già finita si salva sul giorno scelto, stesso orario', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      startTime: new Date(2026, 9, 17, 17, 40).toISOString(),
      lastActivityAt: new Date(2026, 9, 17, 17, 45).toISOString(),
    }));
    await mount();
    fireEvent.change(screen.getByLabelText('Giorno dell\'allenamento'), { target: { value: '2026-10-18' } });
    click('L\'avevo già finito');
    expect(screen.getByText('Riepilogo')).toBeTruthy();

    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody()).toEqual({
      workout_records: [
        { exercise_id: 3, exercise_name: 'Panca piana', weight: 60, reps: '8', intensity_technique: '', is_warmup: false, day_id: 2, set_number: 1, seconds_from_start: null },
      ],
      notes: 'spalla ok',
      idempotency_key: 'chiave-bozza',
      backdated: true,
      start_time: new Date(2026, 9, 18, 17, 40).toISOString(),
      ended_at: new Date(2026, 9, 18, 17, 45).toISOString(),
      time_zone: BROWSER_ZONE,
    });
  });
});

describe('fuso dell\'allenamento', () => {
  it('si legge all\'inizio, sta nella bozza e parte nel salvataggio anche se nel frattempo il dispositivo cambia fuso', async () => {
    currentTimeZone.mockReturnValue('America/New_York');
    await startDay('Push');
    expect(draft().timeZone).toBe('America/New_York');

    currentTimeZone.mockReturnValue('Europe/Rome');
    doSet();
    click('Salta timer');
    doSet();
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().time_zone).toBe('America/New_York');
  });

  it('una bozza senza fuso (salvata da una versione vecchia) usa quello attuale del dispositivo', async () => {
    currentTimeZone.mockReturnValue('Asia/Tokyo');
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...savedDraft, selectedDay: pushDay, selectedDayId: 1, phase: 'summary' }));
    await mount();
    click('Riprendi allenamento');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().time_zone).toBe('Asia/Tokyo');
  });

  it('una bozza con il suo fuso lo conserva alla ripresa, anche salvata in ritardo', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      timeZone: 'America/New_York',
      startTime: new Date(2026, 9, 17, 17, 40).toISOString(),
      lastActivityAt: new Date(2026, 9, 17, 17, 45).toISOString(),
    }));
    await mount();
    fireEvent.change(screen.getByLabelText('Giorno dell\'allenamento'), { target: { value: '2026-10-18' } });
    click('L\'avevo già finito');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody()).toMatchObject({ backdated: true, time_zone: 'America/New_York' });
  });
});

describe('bozza di un altro fuso ripresa a Roma: il giorno è quello del luogo dell\'allenamento', () => {
  // Iniziata a New York il 17 ottobre alle 22:30 (UTC−4), cioè il 18 alle 04:30 a Roma
  const nyDraft = {
    ...savedDraft,
    timeZone: 'America/New_York',
    startTime: '2026-10-18T02:30:00.000Z',
    lastActivityAt: '2026-10-18T02:45:00.000Z',
  };
  beforeEach(() => {
    setBrowserTimeZone('Europe/Rome');
    currentTimeZone.mockReturnValue('Europe/Rome');
    vi.setSystemTime(new Date('2026-10-20T16:00:00.000Z'));
  });
  const openNyDraft = async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(nyDraft));
    await mount();
  };
  const finishAndSave = async () => {
    click('L\'avevo già finito');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody();
  };

  it('il giorno proposto è il 17, quello scritto a New York, e salvarlo non sposta nulla', async () => {
    await openNyDraft();
    expect(screen.getByLabelText('Giorno dell\'allenamento').value).toBe('2026-10-17');

    expect(await finishAndSave()).toMatchObject({
      backdated: true,
      time_zone: 'America/New_York',
      start_time: '2026-10-18T02:30:00.000Z',
      ended_at: '2026-10-18T02:45:00.000Z',
    });
  });

  it('un altro giorno si salva con lo stesso orario di New York (22:30), non quello di Roma', async () => {
    await openNyDraft();
    fireEvent.change(screen.getByLabelText('Giorno dell\'allenamento'), { target: { value: '2026-10-18' } });

    expect(await finishAndSave()).toMatchObject({
      start_time: '2026-10-19T02:30:00.000Z',
      ended_at: '2026-10-19T02:45:00.000Z',
    });
  });

  it('i giorni scelti vanno da 7 giorni prima di oggi a oggi, contati a New York', async () => {
    vi.setSystemTime(new Date('2026-10-20T01:00:00.000Z')); // 20 ottobre 03:00 a Roma, ancora il 19 a New York
    await openNyDraft();
    const input = screen.getByLabelText('Giorno dell\'allenamento');

    expect(input.max).toBe('2026-10-19');
    expect(input.min).toBe('2026-10-12');
  });

  it('l\'inizio mostrato è l\'orologio di New York', async () => {
    await openNyDraft();
    expect(screen.getByText(/Iniziato il .*22:30/)).toBeTruthy();
  });

  it('la card di condivisione dal riepilogo mostra l\'orologio di New York (17, 22:30), non quello di Roma', async () => {
    await openNyDraft();
    await finishAndSave();
    click('Condividi');

    expect(screen.getByTestId('share-card').textContent).toBe('2026-10-17 22:30');
  });

  it('con un altro giorno scelto la card mostra il giorno che si salva', async () => {
    await openNyDraft();
    fireEvent.change(screen.getByLabelText('Giorno dell\'allenamento'), { target: { value: '2026-10-18' } });
    await finishAndSave();
    click('Condividi');

    expect(screen.getByTestId('share-card').textContent).toBe('2026-10-18 22:30');
  });

  it('una bozza senza fuso usa quello attuale del dispositivo, come prima', async () => {
    const old = { ...nyDraft };
    delete old.timeZone;
    localStorage.setItem(DRAFT_KEY, JSON.stringify(old));
    await mount();

    expect(screen.getByLabelText('Giorno dell\'allenamento').value).toBe('2026-10-18');
    expect(await finishAndSave()).toMatchObject({ time_zone: 'Europe/Rome', start_time: '2026-10-18T02:30:00.000Z' });
  });
});

describe('ripresa dal riepilogo: il tempo a pagina chiusa è una pausa', () => {
  const at = (h, m, day = 20) => new Date(2026, 9, day, h, m);
  beforeEach(() => {
    responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] });
  });

  // Allenamento Push dalle 18:00, riepilogo alle 19:00
  const reachSummaryAt19 = async () => {
    await startDay('Push');
    vi.setSystemTime(at(19, 0));
    doSet();
    click('Salta timer');
    doSet();
    expect(screen.getByText('Riepilogo')).toBeTruthy();
  };
  // Bozza dell'allenamento Push delle 18:00, ferma nel riepilogo alle 19:00; overrides cambia i campi
  const summaryDraft = (overrides = {}) => ({
    ...savedDraft,
    activePlan: { id: 5, name: 'Push Pull', days: [pushDay] },
    selectedDay: pushDay,
    selectedDayId: 1,
    workoutNotes: '',
    startTime: at(18, 0).toISOString(),
    lastActivityAt: at(19, 0).toISOString(),
    phase: 'summary',
    ...overrides,
  });
  const storeDraft = (overrides) => localStorage.setItem(DRAFT_KEY, JSON.stringify(summaryDraft(overrides)));
  const closeApp = () => cleanup();
  const reopen = async (when, { label = 'Riprendi allenamento', finishedOn = null } = {}) => {
    vi.setSystemTime(when);
    await mount();
    if (finishedOn) fireEvent.change(screen.getByLabelText('Giorno dell\'allenamento'), { target: { value: finishedOn } });
    click(label);
  };
  const save = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody();
  };

  it('ripresa nel riepilogo senza aggiungere niente: la durata resta 1 h', async () => {
    await reachSummaryAt19();
    closeApp();
    await reopen(at(21, 0));

    expect((await save()).duration_seconds).toBe(3600);
  });

  it('una bozza vecchia senza la fine del riepilogo conta la pausa dall\'ultima serie', async () => {
    storeDraft({
      completedSets: { 9: [
        { setNumber: 1, weight: 60, reps: '8', intensity_technique: '' },
        { setNumber: 2, weight: 62.5, reps: '7', intensity_technique: '' },
      ] },
      idempotencyKey: 'chiave-vecchia',
    });
    vi.setSystemTime(at(21, 0));
    await mount();
    click('Riprendi allenamento');

    expect((await save()).duration_seconds).toBe(3600);
  });

  it('il riepilogo mostra la durata al netto della pausa', async () => {
    await reachSummaryAt19();
    closeApp();
    await reopen(at(21, 0));

    expect(screen.getByText('60:00')).toBeTruthy();
  });

  it('una bozza ferma in allenamento con una pausa già dentro la conserva, senza aggiungerne altre', async () => {
    storeDraft({ phase: 'workout', pausedMs: 2 * 3600 * 1000, lastActivityAt: at(21, 0).toISOString() });
    vi.setSystemTime(at(21, 30));
    await mount();
    click('Riprendi allenamento');
    expect(barLabel()).toMatch(/ · 90:00$/);

    vi.setSystemTime(at(21, 35));
    doSet('62.5', '7');
    expect((await save()).duration_seconds).toBe(5700);
  });

  it('due chiusure nel riepilogo senza aggiungere niente: le pause si sommano nella bozza e la durata resta 1 h', async () => {
    await reachSummaryAt19();
    closeApp();
    await reopen(at(21, 0));
    expect(draft().pausedMs).toBe(2 * 3600 * 1000);
    closeApp();

    await reopen(at(23, 0), { label: 'Continuo ora' });
    expect(draft().pausedMs).toBe(4 * 3600 * 1000);
    expect(screen.getByText('60:00')).toBeTruthy();
    expect((await save()).duration_seconds).toBe(3600);
  });

  describe('già finita il giorno scelto', () => {
    const reopenAsFinished = (when) => reopen(when, { label: 'L\'avevo già finito', finishedOn: '2026-10-19' });

    it('con una pausa già in bozza la fine è al netto della pausa: 1 h 05, fine alle 19:05', async () => {
      storeDraft({
        idempotencyKey: 'chiave-con-pausa',
        lastActivityAt: at(21, 5).toISOString(),
        pausedMs: 2 * 3600 * 1000,
        summaryEndAt: at(21, 5).toISOString(),
      });
      await reopenAsFinished(at(10, 0, 21));

      expect(screen.getByText('65:00')).toBeTruthy();
      expect(await save()).toMatchObject({
        start_time: at(18, 0, 19).toISOString(),
        ended_at: at(19, 5, 19).toISOString(),
      });
    });

    it('riaperta alle 21, chiusa nel riepilogo e riaperta come già finita: la fine resta alle 19:00, mai prima dell\'inizio', async () => {
      await reachSummaryAt19();
      closeApp();
      await reopen(at(21, 0));
      closeApp();

      await reopenAsFinished(at(10, 0, 21));
      expect(screen.getByText('60:00')).toBeTruthy();
      expect(await save()).toMatchObject({
        start_time: at(18, 0, 19).toISOString(),
        ended_at: at(19, 0, 19).toISOString(),
      });
    });

    it('senza una fine nota (né fine del riepilogo né ultima serie) ended_at è null e la durata mostrata 0', async () => {
      storeDraft({ lastActivityAt: null });
      await reopenAsFinished(at(10, 0, 21));

      expect(screen.getByText('00:00')).toBeTruthy();
      const body = await save();
      expect(body).toMatchObject({ backdated: true, start_time: at(18, 0, 19).toISOString(), ended_at: null });
    });

  });
});

describe('salti e uscita', () => {
  it('saltare una serie non avvia il recupero e non la salva; saltare l\'ultimo esercizio porta al riepilogo', async () => {
    await startDay('Push completo');
    doSet();
    click('Salta timer');

    await chooseAction('Salta serie');
    expect(screen.queryByText('Recupero')).toBeNull();
    await advance(0.3);
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();

    await chooseAction('Salta esercizio');
    expect(screen.getByText('Riepilogo')).toBeTruthy();

    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    expect(saveBody().workout_records).toEqual([
      { exercise_id: 3, exercise_name: 'Panca piana', weight: 60, reps: '8', intensity_technique: '', is_warmup: false, day_id: 2, set_number: 1, seconds_from_start: 0 },
    ]);
  });

  it('uscire con conferma cancella la bozza e torna alla home', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    fireEvent.click(screen.getByTestId('CloseIcon').closest('button'));
    expect(screen.getByText('Interrompere l\'allenamento?')).toBeTruthy();
    click('Esci');

    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('/');
  });
});

describe('errori e funzioni bloccate', () => {
  it('un errore nel caricamento delle schede si vede a pagina, con «Riprova»', async () => {
    responses['read_plans.php'] = () => json({}, 500);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount();
    expect(screen.getByText('Errore caricamento schede (500)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeTruthy();
    expect(screen.queryByText('Nessuna scheda attiva')).toBeNull();
  });

  describe('richiesta che non arriva o non è JSON (testo tradotto al posto di quello del browser)', () => {
    const network = () => Promise.reject(new TypeError('Failed to fetch'));
    const saveFromSummary = async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...savedDraft, selectedDay: pushDay, selectedDayId: 1, phase: 'summary' }));
      await mount();
      click('Riprendi allenamento');
      await act(async () => { click('Salva allenamento'); });
      await advance(0);
    };

    it('caricamento con la rete assente', async () => {
      responses['read_plans.php'] = network;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount();
      expect(screen.getByText('Connessione non riuscita. Riprova.')).toBeTruthy();
    });

    it('caricamento con una risposta 200 che non è JSON', async () => {
      responses['read_plans.php'] = () => notJson(200);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount();
      expect(screen.getByText('Il server non risponde. Riprova tra poco.')).toBeTruthy();
    });

    it('salvataggio con la rete assente', async () => {
      responses['record_workout.php'] = network;
      await saveFromSummary();
      expect(screen.getByText('Connessione non riuscita. Riprova.')).toBeTruthy();
      expect(screen.queryByText('Failed to fetch')).toBeNull();
    });

    it('salvataggio con una risposta che non è JSON (504 in HTML)', async () => {
      responses['record_workout.php'] = () => notJson();
      await saveFromSummary();
      expect(screen.getByText('Il server non risponde. Riprova tra poco.')).toBeTruthy();
    });

    it('salvataggio con un messaggio del server: resta quello', async () => {
      responses['record_workout.php'] = () => json({ message: 'Allenamento non valido' }, 400);
      await saveFromSummary();
      expect(screen.getByText('Allenamento non valido')).toBeTruthy();
    });
  });

  it('l\'avviso sta dov\'è di default: in Focus la barra in basso non c\'è e non sale', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: false, days: [pushDay] }] });
    await mount();
    expectNoticeInPlace(screen.getByText('Nessuna scheda attiva trovata. Attivane una dalle schede.'));
  });

  it('senza scheda attiva avvisa e mostra la schermata senza scheda', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: false, days: [pushDay] }] });
    await mount();
    expect(screen.getByText('Nessuna scheda attiva trovata. Attivane una dalle schede.')).toBeTruthy();
    expect(screen.getByText('Nessuna scheda attiva')).toBeTruthy();
  });

  it('senza la funzione Plus i bottoni in allenamento hanno l\'etichetta "Plus" e il nome accessibile "… (Plus)"', async () => {
    await startDay('Push');
    openMenu();
    expect(menuItem('Cambia esercizio (Plus)')).toBeTruthy();
    expect(menuItem('Aggiungi esercizio (Plus)')).toBeTruthy();
  });

  it('senza Plus, anche dopo una serie fatta, «Cambia» e «Aggiungi» hanno lo stesso aspetto: testo pieno ed etichetta "Plus" piena', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    openMenu();
    await advance(500);
    const swap = within(menuItem('Cambia esercizio (Plus)')).getByText('Cambia esercizio');
    expect(getComputedStyle(swap).opacity).toBe('1');
    expect(getComputedStyle(swap).color).toBe(getComputedStyle(within(menuItem('Aggiungi esercizio (Plus)')).getByText('Aggiungi esercizio')).color);
    expect(screen.queryByText('Solo prima della prima serie')).toBeNull();
    const labels = screen.getAllByText('Plus');
    expect(labels).toHaveLength(2);
    labels.forEach((label) => {
      for (let el = label; el && el !== document.body; el = el.parentElement) {
        expect(getComputedStyle(el).opacity).toBe('1');
      }
    });
  });

  it('l\'etichetta è solo testo, senza lucchetto', async () => {
    await startDay('Push');
    expect(screen.queryByTestId('LockIcon')).toBeNull();
  });

  it('con la funzione Plus non c\'è nessuna etichetta "Plus"', async () => {
    responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] });
    await startDay('Push');
    expect(screen.queryByText('Plus')).toBeNull();
    openMenu();
    expect(menuItem('Cambia esercizio')).toBeTruthy();
  });

  it('senza la funzione Plus, cambiare esercizio apre il dialog Plus con il link ai piani', async () => {
    await startDay('Push');
    await chooseAction('Cambia esercizio (Plus)');
    expect(screen.getByText('Funzione Plus')).toBeTruthy();
    expect(screen.getByText("Con Plus o Pro puoi cambiare o aggiungere esercizi durante l'allenamento.")).toBeTruthy();
    expect(screen.queryByText(/dalla sezione schede/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Confronta i piani' }).getAttribute('href')).toBe('/piani');
    expect(fetchMock.mock.calls.some(([url]) => url.includes('exercise/read_all.php'))).toBe(false);
  });

  it('testo al 200%: la finestra Plus spezza le parole lunghe', async () => {
    await startDay('Push');
    await chooseAction('Cambia esercizio (Plus)');
    const dialog = screen.getByRole('dialog');
    expect(getComputedStyle(dialog).overflowWrap).toBe('anywhere');
    // Nessun contenitore: l'unico bottone «Ho capito» non ha regole a contenitore
    expect(isInlineContainer(dialog.closest('.MuiDialog-root'))).toBe(false);
  });
});

describe('finestra Plus: la X in testata', () => {
  const openPlus = async () => {
    await startDay('Push');
    await chooseAction('Cambia esercizio (Plus)');
    return screen.getByRole('dialog', { name: 'Funzione Plus' });
  };

  it('la X «Chiudi» è in testata e «Ho capito» resta in fondo', async () => {
    expectXInHeader(await openPlus(), ['Ho capito']);
  });

  it('la X chiude come «Ho capito» e il fuoco torna a «Altre azioni»', async () => {
    fireEvent.click(closeX(await openPlus()));
    await advance(500);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
  });
});

describe('intestazione della scelta del giorno', () => {
  it('mostra il marchio LiftIndex e non il manubrio', async () => {
    await mount();
    expect(screen.getByTestId('logo-mark')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'LiftIndex' })).toBeNull();
    expect(screen.queryByTestId('FitnessCenterIcon')).toBeNull();
  });
});

// Colori del tema chiaro scritti a mano: text.primary #1a1816, text.secondary #6b6663, rosso brand #d50000, success #15803d.
const INK = 'rgb(26, 24, 22)';
const GREY = 'rgb(107, 102, 99)';
const RED = 'rgb(213, 0, 0)';
const GREEN = 'rgb(21, 128, 61)';
const noShadow = (el) => ['', 'none'].includes(getComputedStyle(el).boxShadow);

describe('colori di Focus: rosso solo per ciò che è distruttivo', () => {
  it('"Conferma serie" resta verde pieno con la spunta, senza ombra', async () => {
    await startDay('Push');
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    const button = screen.getByRole('button', { name: 'Conferma serie' });
    expect(getComputedStyle(button).backgroundColor).toBe(GREEN);
    expect(noShadow(button)).toBe(true);
    expect(button.querySelector('[data-testid="CheckIcon"]')).not.toBeNull();
  });

  it.each([
    ['light', GREEN, 'rgb(255, 255, 255)'],
    ['dark', 'rgb(34, 197, 94)', 'rgb(10, 10, 11)'],
  ])('"Conferma serie" in %s: verde del tema con testo a 4,5:1 (bianco su verde scuro, quasi nero su verde chiaro)', async (mode, bg, fg) => {
    localStorage.setItem('themeMode', mode);
    await startDay('Push');
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    const button = getComputedStyle(screen.getByRole('button', { name: 'Conferma serie' }));
    expect([button.backgroundColor, button.color]).toEqual([bg, fg]);
  });

  it('il cerchio della serie attiva ha bordo e numero in inchiostro, non rossi', async () => {
    await startDay('Push');
    const circle = screen.getByText('1');
    expect(getComputedStyle(circle).borderColor).toBe(INK);
    expect(getComputedStyle(circle).color).toBe(INK);
  });

  it('il cerchio di una serie ancora da fare ha il numero in text.secondary', async () => {
    await startDay('Push');
    expect(getComputedStyle(screen.getByText('2')).color).toBe(GREY);
  });

  it('il cronometro e il contatore degli esercizi sono in text.secondary', async () => {
    await startDay('Push');
    expect(getComputedStyle(barText()).color).toBe(GREY);
  });

  it('il campo con il focus ha il bordo in inchiostro, non rosso', async () => {
    await startDay('Push');
    // All'ingresso il focus va sul titolo della fase: il campo lo prende con un Tab
    act(() => { screen.getByLabelText('Peso (kg)').focus(); });
    const fieldset = screen.getByLabelText('Peso (kg)').closest('.MuiOutlinedInput-root').querySelector('fieldset');
    expect(getComputedStyle(fieldset).borderColor).toBe(INK);
  });

  it('la chip "Ultima volta" della serie in corso ha il bordo in inchiostro, le altre restano al divisore', async () => {
    const sets = [{ weight: 60, reps: '8' }, { weight: 55, reps: '10' }];
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets }] }] });
    await startDay('Push');
    const current = screen.getByText('60 kg × 8').parentElement;
    const other = screen.getByText('55 kg × 10').parentElement;
    expect(getComputedStyle(current).borderColor).toBe(INK);
    expect(getComputedStyle(other).borderColor).not.toBe(RED);
    expect(getComputedStyle(other).borderColor).not.toBe(INK);
  });

  it('"Prossima: Serie 2 di 2" nel recupero è in text.secondary', async () => {
    await startDay('Push');
    doSet();
    expect(getComputedStyle(screen.getByText('Prossima: Serie 2 di 2')).color).toBe(GREY);
  });

  it('nel dialogo di interruzione "Esci" è rosso (i dati non salvati si perdono) e "Continua" no', async () => {
    await startDay('Push');
    fireEvent.click(screen.getByTestId('CloseIcon').closest('button'));
    expect(getComputedStyle(screen.getByRole('button', { name: 'Esci' })).color).toBe(RED);
    expect(getComputedStyle(screen.getByRole('button', { name: 'Continua' })).color).toBe(GREY);
  });

  it('nel dialogo del riepilogo l\'unico bottone rosso è "Scarta ed esci"', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    doSet();
    click('Annulla');
    const red = screen.getAllByRole('button').filter((b) => getComputedStyle(b).color === RED).map((b) => b.textContent);
    expect(red).toEqual(['Scarta ed esci']);
  });

  it('il dialogo Plus ha il bottone "Ho capito" non rosso', async () => {
    await startDay('Push');
    await chooseAction('Cambia esercizio (Plus)');
    expect(getComputedStyle(screen.getByRole('button', { name: 'Ho capito' })).color).not.toBe(RED);
  });
});

// Riga di «Record di oggi»: nome e testo del record (due elementi), spazi stretti come spazi normali
const recordParts = (li) => [...li.lastElementChild.children].map((el) => el.textContent.replace(/\s/g, ' '));
const recordLine = (li) => recordParts(li).join(' ');
// Tipo del record dal testo a schermo: un testo che non è fra questi non ha tipo
const RECORD_TYPE_BY_TEXT = { 'Record di peso': 'weight', 'Record di 1RM stimato': 'oneRM', 'Record di ripetizioni': 'reps' };

describe('riepilogo', () => {
  const toSummary = async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    doSet();
  };

  it('niente trofeo decorativo sopra il titolo', async () => {
    await toSummary();
    const title = screen.getByText('Allenamento completato!');
    expect(title.parentElement.querySelector('[data-testid="EmojiEventsIcon"]')).toBeNull();
  });

  it('"Dettaglio esercizi" non ha una fascia di sfondo e resta in text.secondary', async () => {
    await toSummary();
    const header = screen.getByText('Dettaglio esercizi');
    expect(getComputedStyle(header).color).toBe(GREY);
    expect(['', 'rgba(0, 0, 0, 0)', 'transparent']).toContain(getComputedStyle(header.parentElement).backgroundColor);
  });

  it('il nuovo record di streak con 1 settimana dice "1 settimana consecutiva" (singolare)', async () => {
    responses['record_workout.php'] = () => json({ success: true, id: 77, new_longest: true, current_streak_weeks: 1 });
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...savedDraft, selectedDay: pushDay, selectedDayId: 1, phase: 'summary' }));
    await mount();
    click('Riprendi allenamento');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    expect(screen.getByText('Nuovo record! 🏆 1 settimana consecutiva')).toBeTruthy();
  });

  describe('modulo Livelli non attivo', () => {
    const saveWith = async (result) => {
      responses['record_workout.php'] = () => json({ success: true, id: 77, ...result });
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...savedDraft, selectedDay: pushDay, selectedDayId: 1, phase: 'summary' }));
      await mount();
      click('Riprendi allenamento');
      await act(async () => { click('Salva allenamento'); });
      await advance(0);
    };
    const award = { new_longest: true, current_streak_weeks: 3, leveled_up: true, new_level: 4, unlocked_achievements: [], xp_session_awarded: false, xp_session_reason: 'too_short' };

    it('attivo: festa della streak, riga della streak, motivo dei punti non assegnati e livello', async () => {
      await saveWith(award);
      expect(screen.getByText('Nuovo record! 🏆 3 settimane consecutive')).toBeTruthy();
      expect(screen.getByText(/Nessun XP di sessione/)).toBeTruthy();
      // Nel riquadro e, a voce, nella regione di stato
      expect(screen.getAllByText(/Livello 4/)).toHaveLength(2);
    });

    it('non attivo: né festa, né riga della streak, né motivo dei punti, né livello, né annuncio; il salvataggio riesce', async () => {
      account.user = { modules: { body: true, recovery: true, levels: false, groups: true, ai: true } };
      await saveWith(award);
      expect(screen.queryByText(/Nuovo record! 🏆/)).toBeNull();
      expect(screen.queryByText(/settimane consecutive/)).toBeNull();
      expect(screen.queryByText(/Nessun XP di sessione/)).toBeNull();
      expect(screen.queryByText(/Livello 4/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Fine' })).toBeTruthy();
    });
  });
});

// Riga della tecnica: un gruppo di quattro bottoni con aria-pressed. Nome della cella scelta, '' se nessuna.
const techniqueRow = () => screen.queryByRole('group', { name: 'Tecnica di intensità' });
const techniqueCells = () => within(techniqueRow()).getAllByRole('button');
const shownTechnique = () => techniqueCells().find((c) => c.getAttribute('aria-pressed') === 'true')?.getAttribute('aria-label') ?? '';

describe('riga della tecnica (quattro celle)', () => {
  const FOUR = ['Drop set (stripping)', 'Rest pause', 'Myo-reps', 'Negative'];
  const pressed = () => techniqueCells().map((c) => c.getAttribute('aria-pressed'));
  const cell = (name) => within(techniqueRow()).getByRole('button', { name });
  const withBench = (plannedRows) => {
    const press = { id: 12, exercise_id: 6, exercise_name: 'Pressa', rest: 60, muscle_group: 'gambe', planned_sets: plannedSets(0, plannedRows) };
    responses['read_plans.php'] = () => json({ records: [{ id: 6, name: 'Pressa', is_active: true, days: [{ id: 4, name: 'Pressa', exercises: [press] }] }] });
  };
  const saveAll = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody().workout_records.map((r) => r.intensity_technique);
  };

  it('sono quattro celle e basta, nell\'ordine, con l\'etichetta corta e il nome intero', async () => {
    await startDay('Push');
    expect(techniqueCells().map((c) => c.getAttribute('aria-label'))).toEqual(FOUR);
    expect(techniqueCells().map((c) => c.textContent)).toEqual(['Drop set', 'Rest pause', 'Myo-reps', 'Negative']);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('senza scelta nessuna cella è premuta', async () => {
    await startDay('Push');
    expect(pressed()).toEqual(['false', 'false', 'false', 'false']);
  });

  it('un tocco sceglie, un altro tocco sulla stessa toglie', async () => {
    await startDay('Push');
    fireEvent.click(cell('Myo-reps'));
    expect(shownTechnique()).toBe('Myo-reps');
    fireEvent.click(cell('Myo-reps'));
    expect(shownTechnique()).toBe('');
    expect(pressed()).toEqual(['false', 'false', 'false', 'false']);
  });

  it('una sola alla volta: sceglierne un\'altra sposta la scelta', async () => {
    await startDay('Push');
    fireEvent.click(cell('Negative'));
    fireEvent.click(cell('Rest pause'));
    expect(pressed()).toEqual(['false', 'true', 'false', 'false']);
  });

  it('parte preselezionata se la scheda la prevede per quella serie', async () => {
    withBench([{ min: 8, max: 8 }, { min: 6, max: 6, technique: 'Rest Pause' }]);
    await startDay('Pressa');
    expect(shownTechnique()).toBe('');
    doSet('50', '8');
    click('Salta timer');
    expect(shownTechnique()).toBe('Rest pause');
  });

  it('una tecnica tolta in scheda non si preseleziona: la serie parte senza e si salva senza', async () => {
    withBench([{ min: 8, max: 8, technique: 'Super Set' }, { min: 6, max: 6 }]);
    await startDay('Pressa');
    expect(shownTechnique()).toBe('');
    expect(pressed()).toEqual(['false', 'false', 'false', 'false']);
    doSet('50', '8');
    click('Salta timer');
    doSet('50', '6');
    expect(await saveAll()).toEqual(['', '']);
  });

  // Una tecnica tolta non ha una cella: a schermo non si vedrebbe comunque, la prova è la serie salvata
  it('una tecnica tolta sulla serie dopo: la serie si salva senza tecnica', async () => {
    withBench([{ min: 8, max: 8 }, { min: 6, max: 6, technique: 'Super Set' }]);
    await startDay('Pressa');
    doSet('50', '8');
    click('Salta timer');
    expect(screen.getByText('Serie 2 di 2')).toBeTruthy();
    doSet('50', '6');
    expect(await saveAll()).toEqual(['', '']);
  });

  it('riprendendo la bozza su una serie con una tecnica tolta, la serie si salva senza tecnica', async () => {
    const press = { id: 12, exercise_id: 6, exercise_name: 'Pressa', rest: 60, muscle_group: 'gambe', planned_sets: plannedSets(0, [{ min: 8, max: 8 }, { min: 6, max: 6, technique: 'Super Set' }]) };
    const day = { id: 4, name: 'Pressa', exercises: [press] };
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [day] }] });
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft, activePlan: { id: 5, name: 'Push Pull', days: [day] }, selectedDay: day, selectedDayId: 4,
      completedSets: { 12: [{ setNumber: 1, weight: 50, reps: '8', intensity_technique: '' }] }, currentSetIndex: 1,
    }));
    await mount();
    click('Riprendi allenamento');
    expect(screen.getByText('Serie 2 di 2')).toBeTruthy();
    doSet('50', '6');
    expect(await saveAll()).toEqual(['', '']);
  });

  it('il valore scelto finisce nella serie salvata; senza scelta resta vuoto come prima', async () => {
    await startDay('Push completo');
    doSet('60', '8');
    click('Salta timer');
    fireEvent.click(cell('Negative'));
    doSet('62.5', '7');
    await advance(0.3);
    doSet('20', '12');
    click('Salta timer');
    doSet('20', '12');
    expect(await saveAll()).toEqual(['', 'Negative', '', '']);
  });

  it('la scelta non passa alla serie dopo', async () => {
    await startDay('Push');
    fireEvent.click(cell('Drop set (stripping)'));
    doSet('60', '8');
    click('Salta timer');
    expect(shownTechnique()).toBe('');
  });

  it('le celle sono in Lexend 500, quella scelta in 700 con il bordo ispessito da un\'ombra interna: la larghezza del bordo non cambia', async () => {
    await startDay('Push');
    const style = (c) => getComputedStyle(c);
    techniqueCells().forEach((c) => expect([style(c).fontFamily, style(c).fontWeight]).toEqual(['"Lexend", sans-serif', '500']));
    expect(style(cell('Rest pause')).borderTopWidth).toBe('1px');
    fireEvent.click(cell('Rest pause'));
    expect([style(cell('Rest pause')).fontFamily, style(cell('Rest pause')).fontWeight]).toEqual(['"Lexend", sans-serif', '700']);
    expect(style(cell('Rest pause')).borderTopWidth).toBe('1px');
    expect(style(cell('Rest pause')).boxShadow).toContain('inset');
  });

  it('le celle hanno una zona di tocco di almeno 44 px di altezza', async () => {
    await startDay('Push');
    techniqueCells().forEach((c) => expect(getComputedStyle(c).minHeight).toBe('44px'));
  });
});

describe('serie di riscaldamento della scheda (#67)', () => {
  // 2 riscaldamenti + 2 serie da 5, la seconda con Rest pause
  const squat = {
    id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, muscle_group: 'gambe', equipment: 'bilanciere',
    planned_sets: plannedSets(2, [{ min: 5, max: 5 }, { min: 5, max: 5, technique: 'Rest Pause' }]),
  };
  const legDay = { id: 3, name: 'Gambe', exercises: [squat] };
  const lastTime = [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 5, name: 'Squat', sets: [
    { weight: 40, reps: '8', is_warmup: true }, { weight: 100, reps: '5' }, { weight: 95, reps: '6' },
  ] }] }];

  beforeEach(() => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Gambe', is_active: true, days: [legDay] }] });
    responses['workout_history/read.php'] = () => json({ records: lastTime });
  });

  it('i pallini del riscaldamento (R1, R2) vengono prima di quelli delle serie', async () => {
    await startDay('Gambe');
    expect(screen.getByRole('button', { name: /^Serie fatte/ }).textContent).toBe('R1R212');
  });

  it('in riscaldamento: sottotitolo dedicato, peso vuoto, nessun obiettivo ripetizioni, niente tecnica né chip evidenziata', async () => {
    await startDay('Gambe');
    expect(screen.getByText('Riscaldamento 1 di 2')).toBeTruthy();
    expect(screen.queryByText(/^Serie 1 di/)).toBeNull();
    expect(screen.getByLabelText('Peso (kg)').value).toBe('');
    expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('');
    expect(techniqueRow()).toBeNull();
    // Le chip sono le sole serie allenanti dell'ultima volta e nessuna è quella in corso
    expect(screen.queryAllByRole('listitem', { current: true })).toHaveLength(0);
    expect(screen.queryByText('40 kg × 8')).toBeNull();
  });

  it('dopo una serie di riscaldamento parte il recupero della scheda, saltabile', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    expect(screen.getByText('Recupero')).toBeTruthy();
    expect(screen.getByText('01:00')).toBeTruthy();
    expect(screen.getByText('Prossima: Riscaldamento 2 di 2')).toBeTruthy();
    click('Salta timer');
    expect(screen.getByText('Riscaldamento 2 di 2')).toBeTruthy();
    expect(screen.getByLabelText('Peso (kg)').value).toBe('');
  });

  it('finito il riscaldamento la prima serie allenante ha il peso suggerito (100 kg raggiunti: 102,5), l\'obiettivo, la tecnica e la chip evidenziata', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    doSet('60', '5');
    click('Salta timer');
    expect(screen.getByText('Serie 1 di 2')).toBeTruthy();
    expect(screen.getByLabelText('Peso (kg)').value).toBe('102.5');
    expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('5');
    expect(techniqueRow()).toBeTruthy();
    // La tecnica è della seconda serie allenante, non della prima
    expect(shownTechnique()).toBe('');
    expect(screen.getByRole('listitem', { current: true }).textContent).toBe('100\u00a0kg\u00a0×\u00a05');
    // Saltare la prima serie allenante equivale a saltare l'esercizio; "Salta riscaldamento" non c'è più
    expect(screen.queryByRole('button', { name: 'Salta serie' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salta riscaldamento' })).toBeNull();
  });

  it('"Salta riscaldamento" salta le serie rimaste senza recupero e porta alla prima serie allenante', async () => {
    await startDay('Gambe');
    expect(screen.queryByRole('button', { name: 'Salta serie' })).toBeNull();
    await chooseAction('Salta riscaldamento');
    expect(screen.queryByText('Recupero')).toBeNull();
    expect(screen.getByText('Serie 1 di 2')).toBeTruthy();
    expect(screen.getByLabelText('Peso (kg)').value).toBe('102.5');
    expect(screen.getByRole('button', { name: /^Serie fatte/ }).getAttribute('aria-label')).toBe('Serie fatte: 0 di 4, 2 saltate');
    expect(draft()).toMatchObject({ currentSetIndex: 2, skippedSets: { 11: [0, 1] } });
  });

  it('salva is_warmup e set_number di seguito nell\'ordine; il riscaldamento senza tecnica', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    doSet('60', '5');
    click('Salta timer');
    doSet('100', '5');
    click('Salta timer');
    doSet('100', '4');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.set_number, r.weight, r.reps, r.is_warmup, r.intensity_technique])).toEqual([
      [1, 20, '10', true, ''],
      [2, 60, '5', true, ''],
      [3, 100, '5', false, ''],
      [4, 100, '4', false, 'Rest Pause'],
    ]);
  });

  it('con un riscaldamento saltato i numeri restano consecutivi', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    await chooseAction('Salta riscaldamento');
    doSet('100', '5');
    click('Salta timer');
    doSet('100', '4');
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.set_number, r.is_warmup])).toEqual([[1, true], [2, false], [3, false]]);
  });

  it('la bozza salvata a metà riscaldamento riprende dalla serie giusta', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      activePlan: { id: 5, name: 'Gambe', days: [legDay] },
      selectedDay: legDay,
      selectedDayId: 3,
      completedSets: { 11: [{ setNumber: 1, weight: 20, reps: '10', intensity_technique: '', is_warmup: true }] },
      currentSetIndex: 1,
    }));
    await mount();
    click('Riprendi allenamento');
    expect(screen.getByText('Riscaldamento 2 di 2')).toBeTruthy();
    expect(techniqueRow()).toBeNull();
  });

  it('una bozza di prima delle serie pianificate viene scartata: nessun invito a riprendere', async () => {
    const old = { ...savedDraft };
    delete old.plannedSetsFormat;
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...old,
      activePlan: { id: 5, name: 'Gambe', days: [{ ...legDay, exercises: [{ id: 11, exercise_id: 5, exercise_name: 'Squat', sets: 2, warmup_sets: 2, reps: '5' }] }] },
      selectedDay: legDay,
      selectedDayId: 3,
      currentSetIndex: 1,
    }));
    await mount();
    expect(screen.queryByText('Riprendi allenamento')).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(screen.getAllByText('Gambe').length).toBeGreaterThan(0);
  });

  it('serie per serie: obiettivo in grigio della serie in corso e tecnica solo sulla serie che la prevede (12 / 10 / a cedimento min. 6 + Drop set)', async () => {
    const press = {
      id: 12, exercise_id: 6, exercise_name: 'Pressa', rest: 60, muscle_group: 'gambe',
      planned_sets: plannedSets(0, [{ min: 12, max: 12 }, { min: 10, max: 10 }, { min: 6, failure: true, technique: DROP }]),
    };
    const day = { id: 4, name: 'Pressa', exercises: [press] };
    responses['read_plans.php'] = () => json({ records: [{ id: 6, name: 'Pressa', is_active: true, days: [day] }] });
    await startDay('Pressa');

    expect(screen.getByText('Serie 1 di 3')).toBeTruthy();
    expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('12');
    expect(shownTechnique()).toBe('');
    doSet('50', '12');
    click('Salta timer');

    expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('10');
    expect(shownTechnique()).toBe('');
    doSet('50', '10');
    click('Salta timer');

    expect(screen.getByText('Serie 3 di 3')).toBeTruthy();
    expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('a cedimento (min. 6)');
    expect(shownTechnique()).toBe('Drop set (stripping)');
  });

  it('riepilogo: il riscaldamento ha il badge "Risc." e non entra nel conteggio delle serie', async () => {
    await startDay('Gambe');
    await chooseAction('Salta riscaldamento');
    doSet('100', '5');
    click('Salta timer');
    doSet('100', '4');
    expect(screen.getByText('Riepilogo')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Serie' })).getByText('2')).toBeTruthy();
    expect(screen.queryByText('Risc.')).toBeNull();
  });

  it('riepilogo con un riscaldamento fatto: badge sulla serie e conteggio senza riscaldamento', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    await chooseAction('Salta riscaldamento');
    doSet('100', '5');
    click('Salta timer');
    doSet('100', '4');
    expect(within(screen.getByText('20 kg × 10')).getByText('Risc.')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Serie' })).getByText('2')).toBeTruthy();
  });

  it('nella finestra "Serie fatte" la prima serie allenante è "Serie 1", i riscaldamenti "Riscaldamento 1" e "Riscaldamento 2"', async () => {
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    doSet('60', '5');
    click('Salta timer');
    doSet('100', '5');
    click('Salta timer');
    fireEvent.click(screen.getByRole('button', { name: /^Serie fatte/ }));
    await advance(500);
    const dialog = within(screen.getByRole('dialog', { name: 'Serie fatte' }));
    expect(dialog.getByText('Riscaldamento 1')).toBeTruthy();
    expect(dialog.getByText('Riscaldamento 2')).toBeTruthy();
    expect(dialog.getByText('Serie 1')).toBeTruthy();
    expect(dialog.queryByText('Serie 3')).toBeNull();
  });

  describe('cambio esercizio', () => {
    beforeEach(() => {
      responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] });
    });
    const swapToCroci = async () => {
      await chooseAction('Cambia esercizio');
      await advance(0);
      // Il catalogo è in cache di modulo e parte dal gruppo muscolare dell'esercizio: si cerca per nome
      fireEvent.change(screen.getByPlaceholderText(/^Cerca/), { target: { value: 'Croci' } });
      fireEvent.click(screen.getByText('Croci ai cavi'));
    };

    it('dopo "Salta riscaldamento", senza serie fatte, si può cambiare e si riparte dal riscaldamento della scheda', async () => {
      await startDay('Gambe');
      await chooseAction('Salta riscaldamento');
      await swapToCroci();
      expect(screen.queryByText('Puoi cambiare l\'esercizio solo prima di aver fatto una serie')).toBeNull();
      expect(screen.getByText('Ora: Croci ai cavi')).toBeTruthy();
      expect(screen.getByText('Riscaldamento 1 di 2')).toBeTruthy();
    });

    it('con una serie di riscaldamento già fatta il cambio è rifiutato', async () => {
      await startDay('Gambe');
      doSet('20', '10');
      click('Salta timer');
      await chooseAction('Cambia esercizio Solo prima della prima serie');
      await advance(0);
      expect(screen.getByText('Puoi cambiare l\'esercizio solo prima di aver fatto una serie')).toBeTruthy();
      // Il picker non si è aperto (il catalogo può essere già in cache di modulo: non si guarda la rete)
      expect(screen.queryByPlaceholderText(/^Cerca/)).toBeNull();
    });
  });

  it('se nell\'ultima sessione ci sono solo riscaldamenti non suggerisce nessun peso', async () => {
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 5, name: 'Squat', sets: [
      { weight: 40, reps: '8', is_warmup: true },
    ] }] }] });
    await startDay('Gambe');
    await chooseAction('Salta riscaldamento');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('');
  });

  it('un esercizio saltato dopo soli riscaldamenti non conta tra gli esercizi del riepilogo', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Gambe', is_active: true, days: [{ id: 3, name: 'Gambe', exercises: [squat, { ...fly, id: 12 }] }] }] });
    await startDay('Gambe');
    doSet('20', '10');
    click('Salta timer');
    await chooseAction('Salta esercizio');
    await advance(0.3);
    doSet('30', '12');
    click('Salta timer');
    doSet('30', '12');
    expect(screen.getByText('Riepilogo')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Esercizi' })).getByText('1')).toBeTruthy();
  });

  it('il bottone dei pallini dice le serie fatte e quelle saltate', async () => {
    await startDay('Gambe');
    const name = () => screen.getByRole('button', { name: /^Serie fatte/ }).getAttribute('aria-label').replace(/\u00a0/g, ' ');
    expect(name()).toBe('Serie fatte: 0 di 4');
    doSet('20', '10');
    click('Salta timer');
    expect(name()).toBe('Serie fatte: 1 di 4. 20 kg × 10');
    await chooseAction('Salta riscaldamento');
    expect(name()).toBe('Serie fatte: 1 di 4, 1 saltata. 20 kg × 10');
  });
});

describe('ordine reale e orario delle serie (#26)', () => {
  // Scheda riordinata: la riga con id 20 viene prima di quella con id 10
  const benchFirst = { ...bench, id: 20, planned_sets: plannedSets(0, [{ min: 8, max: 10 }]) };
  const flySecond = { ...fly, id: 10, planned_sets: plannedSets(0, [{ min: 12, max: 12 }]) };
  const reorderedDay = { id: 3, name: 'Riordinata', exercises: [benchFirst, flySecond] };
  const save = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody();
  };

  beforeEach(() => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [reorderedDay] }] });
  });

  it('le serie si salvano nell\'ordine in cui sono state fatte, non in quello degli id delle righe', async () => {
    await startDay('Riordinata');
    await advance(30);
    doSet('60', '8');
    await advance(0.3);
    await advance(45);
    doSet('20', '12');
    expect(screen.getByText('Riepilogo')).toBeTruthy();

    const { workout_records: records } = await save();
    expect(records.map((r) => [r.exercise_id, r.seconds_from_start])).toEqual([[3, 30], [4, 75]]);
  });

  it('i gruppi senza orario (bozza vecchia) vanno in fondo, dopo quelli con l\'orario', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      completedSets: {
        9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }],
        10: [{ setNumber: 1, weight: 20, reps: '12', intensity_technique: '', seconds_from_start: 400 }],
      },
      currentExerciseIndex: 1,
      currentSetIndex: 1,
    }));
    await mount();
    click('Riprendi allenamento');
    await chooseAction('Salta serie');
    await advance(0.3);
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.exercise_id, r.seconds_from_start])).toEqual([[4, 400], [3, null]]);
  });

  it('un gruppo il cui inizio manca (prima serie senza orario) va in fondo anche se le sue serie dopo hanno l\'orario', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft,
      completedSets: {
        9: [
          { setNumber: 1, weight: 60, reps: '8', intensity_technique: '' },
          { setNumber: 2, weight: 60, reps: '8', intensity_technique: '', seconds_from_start: 900 },
        ],
        10: [{ setNumber: 1, weight: 20, reps: '12', intensity_technique: '', seconds_from_start: 1200 }],
      },
      currentExerciseIndex: 1,
      currentSetIndex: 1,
    }));
    await mount();
    click('Riprendi allenamento');
    await chooseAction('Salta serie');
    await advance(0.3);
    await act(async () => { click('Salva allenamento'); });
    await advance(0);

    expect(saveBody().workout_records.map((r) => [r.exercise_id, r.seconds_from_start])).toEqual([[4, 1200], [3, null], [3, 900]]);
  });
});

// «Inizia» della Home porta qui il giorno proposto nello stato della navigazione: è solo già scelto, non parte nulla
describe('giorno proposto dalla Home', () => {
  const startButton = () => screen.getByRole('button', { name: 'Inizia allenamento' });

  it('un giorno della scheda attiva è già scelto nella scelta del giorno, e l\'allenamento non parte da solo', async () => {
    mockLocation.state = { suggestedDayId: 2 };
    await mount();
    expect(dayChoice()).toBe('Push completo');
    expect(startButton().disabled).toBe(false);
    expect(screen.queryByText(/^Serie 1 di/)).toBeNull();
    expect(saveBody()).toBeNull();
  });

  it('vale una volta: letto, si toglie dallo stato della navigazione (ricarica e indietro non lo ripropongono)', async () => {
    mockLocation.state = { suggestedDayId: 2 };
    await mount();
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/focus', search: '' }, { replace: true, state: null });
  });

  it('senza giorno proposto non si tocca la cronologia', async () => {
    await mount();
    expect(mockNavigate).not.toHaveBeenCalledWith(expect.anything(), { replace: true, state: null });
  });

  it('l\'utente può cambiarlo', async () => {
    mockLocation.state = { suggestedDayId: 2 };
    await mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    expect(dayChoice()).toBe('Push');
  });

  it('un giorno che non è della scheda attiva si ignora in silenzio', async () => {
    mockLocation.state = { suggestedDayId: 99 };
    await mount();
    expect(dayChoice()).toBe('');
    expect(startButton().disabled).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('senza stato di navigazione la scelta resta vuota (con più giorni)', async () => {
    await mount();
    expect(dayChoice()).toBe('');
  });

  it('con una bozza da riprendere la scelta aspetta; scartata la bozza, il giorno proposto è già scelto', async () => {
    mockLocation.state = { suggestedDayId: 1 };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    expect(screen.getByText('Allenamento in sospeso')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    click('Scarta e inizia nuovo');
    expect(dayChoice()).toBe('Push');
  });
});

describe('scelta del giorno con le etichette', () => {
  const radios = () => screen.getAllByRole('radio');

  it('al posto della tendina: un\'etichetta per giorno, nessuna scelta, «Inizia» spento', async () => {
    await mount();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(radios().map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([['Push', 'false'], ['Push completo', 'false']]);
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(true);
    expect(screen.queryByText(/^Esercizi \(/)).toBeNull();
  });

  it('scegliere un giorno mostra i suoi esercizi e accende «Inizia»; sceglierne un altro sposta la scelta', async () => {
    await mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    expect(dayChoice()).toBe('Push');
    expect(screen.getByText('Panca piana')).toBeTruthy();
    expect(screen.queryByText('Croci')).toBeNull();
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: 'Push completo' }));
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(screen.getByText('Croci')).toBeTruthy();
  });

  it('una sola etichetta è nell\'ordine di Tab: senza scelta la prima, con una scelta quella scelta', async () => {
    await mount();
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1]);
    fireEvent.click(screen.getByRole('radio', { name: 'Push completo' }));
    expect(radios().map((r) => r.tabIndex)).toEqual([-1, 0]);
  });

  it('tastiera: le frecce spostano il fuoco e la scelta, con giro dalla fine all\'inizio e viceversa', async () => {
    await mount();
    screen.getByRole('radio', { name: 'Push' }).focus();
    fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
    expect(dayChoice()).toBe('Push completo');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Push completo' }));
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(dayChoice()).toBe('Push');
    fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });
    expect(dayChoice()).toBe('Push completo');
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(dayChoice()).toBe('Push');
  });

  it('le etichette sono in Lexend 500 anche da scelte, con il bordo ispessito da un\'ombra interna: né peso né larghezza del bordo cambiano', async () => {
    await mount();
    const style = (r) => getComputedStyle(r);
    radios().forEach((r) => expect([style(r).fontFamily, style(r).fontWeight]).toEqual(['"Lexend", sans-serif', '500']));
    expect(style(radios()[0]).borderTopWidth).toBe('1px');
    fireEvent.click(radios()[0]);
    expect([style(radios()[0]).fontFamily, style(radios()[0]).fontWeight]).toEqual(['"Lexend", sans-serif', '500']);
    expect(style(radios()[0]).borderTopWidth).toBe('1px');
    expect(style(radios()[0]).boxShadow).toContain('inset');
  });

  it('la zona di tocco è di almeno 44 px di altezza', async () => {
    await mount();
    radios().forEach((r) => expect(getComputedStyle(r).minHeight).toBe('44px'));
  });

  it('il titolo della pagina viene dalle traduzioni', async () => {
    await mount();
    expect(screen.getByRole('heading', { level: 1, name: 'Focus mode' })).toBeTruthy();
  });
});

describe('scelta del giorno con una scheda appena creata', () => {
  const emptyDay = { id: 3, name: 'Giorno 1', exercises: [] };
  const withDays = (days) => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days }] });
  };

  it('con un solo giorno è già scelto e si può iniziare subito', async () => {
    withDays([pushDay]);
    await mount();
    expect(dayChoice()).toBe('Push');
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(false);
  });

  it('con più giorni nessuno è scelto, come prima', async () => {
    await mount();
    expect(dayChoice()).toBe('');
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(true);
  });

  it('un giorno senza esercizi lascia il bottone spento e dice dove aggiungerli', async () => {
    withDays([emptyDay]);
    await mount();
    expect(screen.getByRole('button', { name: 'Inizia allenamento' }).disabled).toBe(true);
    expect(screen.getByText(/Questo giorno non ha esercizi\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Schede' }));
    expect(mockNavigate).toHaveBeenCalledWith('/schede');
  });

  it('il messaggio non compare finché non c\'è un giorno scelto né quando ha esercizi', async () => {
    await mount();
    expect(screen.queryByText(/Questo giorno non ha esercizi/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    expect(screen.queryByText(/Questo giorno non ha esercizi/)).toBeNull();
  });
});

describe('nomi accessibili', () => {
  it('scelta del giorno: il tasto indietro e il gruppo dei giorni hanno un nome, e ogni giorno è un\'opzione col suo nome', async () => {
    await mount();
    expect(screen.getByRole('button', { name: 'Indietro' })).toBeTruthy();
    const group = screen.getByRole('radiogroup', { name: 'Seleziona giorno' });
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? r.textContent)).toEqual(['Push', 'Push completo']);
    expect(unnamedControls()).toEqual([]);
  });

  it('allenamento: uscita, avanzamento e riga della tecnica hanno un nome', async () => {
    await startDay('Push');
    expect(screen.getByRole('button', { name: 'Esci dall\'allenamento' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Avanzamento dell\'allenamento' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Tecnica di intensità' })).toBeTruthy();
    expect(unnamedControls()).toEqual([]);
  });

  it('recupero: il cerchio che si svuota dice che cosa misura, quello di sfondo non è esposto', async () => {
    await startDay('Push');
    doSet();
    expect(screen.getByRole('progressbar', { name: 'Avanzamento del recupero' })).toBeTruthy();
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(unnamedControls()).toEqual([]);
  });

  it('riepilogo: il tasto per uscire ha un nome', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    doSet();
    expect(screen.getByRole('button', { name: 'Esci dall\'allenamento' })).toBeTruthy();
    expect(unnamedControls()).toEqual([]);
  });

  it('il picker degli esercizi: il tasto di chiusura ha un nome e non finisce in quello del dialogo', async () => {
    responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] });
    await startDay('Push');
    await chooseAction('Cambia esercizio');
    await advance(0);
    expect(screen.getByRole('dialog', { name: 'Cambia esercizio' })).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chiudi' })).toBeTruthy();
    expect(unnamedControls()).toEqual([]);
  });
});

describe('Focus: struttura della pagina e annunci (WCAG 1.3.1, 2.4.6, 4.1.3)', () => {
  // Livelli dei titoli nell'ordine del documento: il primo è 1 e non si salta mai un livello scendendo
  const headingLevels = () => screen.getAllByRole('heading').map((h) => Number(h.tagName[1]));
  const expectOrderedOutline = () => {
    const levels = headingLevels();
    expect(levels[0]).toBe(1);
    levels.forEach((level, i) => { if (i > 0) expect(level - levels[i - 1]).toBeLessThanOrEqual(1); });
  };
  const toRest = async () => { await startDay('Push'); doSet(); };
  const toSummary = async () => { await toRest(); click('Salta timer'); doSet(); };
  const live = () => screen.getByRole('status');

  it.each([
    ['scelta del giorno', async () => { await mount(); }, 'Focus mode'],
    ['allenamento', async () => { await startDay('Push'); }, 'Panca piana'],
    ['recupero', toRest, 'Recupero'],
    ['riepilogo', toSummary, 'Riepilogo'],
  ])('%s: un solo <main>, un solo h1 con il nome della fase e livelli in ordine', async (_, go, title) => {
    await go();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s.map((h) => h.textContent)).toEqual([title]);
    expect(h1s[0].getAttribute('tabindex')).toBe('-1');
    expectOrderedOutline();
  });

  it('riepilogo dopo il salvataggio: ancora un solo h1 e livelli in ordine', async () => {
    await toSummary();
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expectOrderedOutline();
  });

  it('invito a riprendere la bozza: un h1 e livelli in ordine', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expectOrderedOutline();
  });

  it('la prima apertura non sposta il focus', async () => {
    await mount();
    expect(document.activeElement).toBe(document.body);
  });

  it('a ogni cambio di fase il focus va sul titolo della nuova fase, mai su un campo (la tastiera non si apre da sola)', async () => {
    await startDay('Push');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Panca piana' }));
    doSet();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Recupero' }));
    click('Salta timer');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Panca piana' }));
    doSet();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Riepilogo' }));
  });

  it('la serie si apre con il peso precompilato e senza campi a fuoco; al tocco il fuoco va sul campo', async () => {
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 82.5, reps: '8' }] }] }] });
    await startDay('Push');
    const weight = screen.getByLabelText('Peso (kg)');
    expect(weight.value).toBe('82.5');
    expect(isTextField(document.activeElement)).toBe(false);
    act(() => weight.focus());
    expect(document.activeElement).toBe(weight);
  });

  it('dalla scelta del giorno e dal recupero la schermata nuova parte dall\'alto, anche se la pagina era scorsa', async () => {
    await mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    const scrollTo = vi.spyOn(window, 'scrollTo');
    click('Inizia allenamento');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    doSet();
    scrollTo.mockClear();
    click('Salta timer');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('il titolo prende il fuoco senza far scorrere la pagina: l\'unico scorrimento è il ritorno in cima', async () => {
    await mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Push' }));
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    click('Inizia allenamento');
    const onTitle = focus.mock.calls.filter((_, i) => focus.mock.contexts[i].tagName === 'H1');
    expect(onTitle.length).toBeGreaterThan(0);
    onTitle.forEach(([options]) => expect(options).toEqual({ preventScroll: true }));
  });

  it('la prima schermata e il caricamento non scorrono la pagina', async () => {
    const { arrivano } = pianiInRitardo(pushDay);
    const scrollTo = vi.spyOn(window, 'scrollTo');
    render(<ThemeModeProvider><FocusWorkout /></ThemeModeProvider>);
    await advance(0);
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => { arrivano(); });
    await advance(0);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('dopo il salvataggio il pulsante sparisce: il focus va sul titolo, non su body', async () => {
    await toSummary();
    act(() => screen.getByRole('button', { name: 'Salva allenamento' }).focus());
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Riepilogo' }));
  });

  it('la regione live c\'è già alla prima schermata ed è vuota', async () => {
    await mount();
    expect(live()).toBeTruthy();
    expect(live().textContent).toBe('');
  });

  it('a fine recupero la stessa regione live annuncia la fine, una volta sola; prima resta vuota', async () => {
    await toRest();
    const region = live();
    expect(region.textContent).toBe('');
    await advance(89);
    expect(region.textContent).toBe('');
    await advance(1);
    expect(region.textContent).toBe('Recupero finito: puoi fare la serie successiva');
    expect(live()).toBe(region);
    click('Salta timer');
    expect(live().textContent).toBe('');
  });
});

describe('peso in kg: il testo del campo resta com\'è scritto', () => {
  it('serie saltata: il peso scritto come "20.0" torna uguale alla serie dopo', async () => {
    const threeSets = { ...bench, planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })) };
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [threeSets] }] }] });
    await startDay('Push');
    doSet('60', '8');
    click('Salta timer');
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '20.0' } });
    await chooseAction('Salta serie');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('20.0');
  });

  it('corpo libero: la zavorra scritta come "5.0" resta "5.0" nella serie dopo', async () => {
    const pullups = { ...bench, equipment: 'corpo_libero', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })) };
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [pullups] }] }] });
    await startDay('Push');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('0');
    doSet('5.0', '8');
    click('Salta timer');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('5.0');
  });

  it('la serie precedente suggerita parte com\'è nella sessione scorsa, senza riscrivere il numero', async () => {
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 82.5, reps: '8' }] }] }] });
    await startDay('Push');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('82.5');
  });
});

describe('peso in libbre: dati sempre in kg', () => {
  const lastTime = (sets) => { responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets }] }] }); };
  const saveNow = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody().workout_records.map((r) => r.weight);
  };
  beforeEach(() => { account.weightUnit = 'lb'; });

  it('il campo si chiama in lb, con limite 2204,5 e passo 2,5', async () => {
    await startDay('Push');
    const field = screen.getByLabelText('Peso (lb)');
    expect(screen.queryByLabelText('Peso (kg)')).toBeNull();
    expect(field.getAttribute('max')).toBe('2204.5');
    expect(field.getAttribute('step')).toBe('2.5');
  });

  it('ultima volta e campo precompilato sono in lb; confermare senza toccare salva i kg originali (100, non 100,02)', async () => {
    lastTime([{ weight: 100, reps: '8' }, { weight: 90, reps: '8' }]);
    await startDay('Push');
    screen.getByText('220,5 lb × 8');
    expect(screen.getByLabelText('Peso (lb)').value).toBe('220.5');
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    click('Conferma serie');
    click('Salta timer');
    // la serie dopo parte vuota: scritta dall'utente in lb
    fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    click('Conferma serie');
    screen.getByText('220,5 lb × 8');
    expect(await saveNow()).toEqual([100, 90.72]);
  });

  it('la serie saltata riporta alla successiva il peso scritto, in kg giusti', async () => {
    const threeSets = { ...bench, planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })) };
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [threeSets] }] }] });
    await startDay('Push');
    doSetLb('220', '8');
    click('Salta timer');
    fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: '200' } });
    await chooseAction('Salta serie');
    expect(screen.getByLabelText('Peso (lb)').value).toBe('200');
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    click('Conferma serie');
    expect(await saveNow()).toEqual([99.79, 90.72]);
  });

  it('un peso oltre il limite in lb non si conferma', async () => {
    await startDay('Push');
    fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: '2204.75' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    expect(screen.getByRole('button', { name: 'Conferma serie' }).disabled).toBe(true);
  });

  it('la bozza resta in kg: scritto in lb, nella bozza ci sono i kg', async () => {
    await startDay('Push');
    doSetLb('220', '8');
    expect(draft().completedSets[9][0].weight).toBe(99.79);
    expect(JSON.stringify(draft())).not.toMatch(/220/);
  });

  it('una bozza in kg ripresa da un utente in lb mostra le libbre e non cambia i kg', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedDraft));
    await mount();
    click('Riprendi allenamento');
    fireEvent.click(screen.getByRole('button', { name: /^Serie fatte/ }));
    await advance(500);
    screen.getByText('132,25 lb × 8');
    expect(draft().completedSets[9][0].weight).toBe(60);
  });

  it('il riepilogo scrive le serie in lb', async () => {
    await startDay('Push');
    doSetLb('220', '8');
    click('Salta timer');
    doSetLb('225', '7');
    // Siamo nel riepilogo, non più nell'elenco delle serie fatte della fase di allenamento
    screen.getByRole('heading', { level: 1, name: 'Riepilogo' });
    expect(screen.queryByText('Serie completate')).toBeNull();
    screen.getByText('220 lb × 8');
    screen.getByText('225 lb × 7');
    expect(await saveNow()).toEqual([99.79, 102.06]);
  });
});

const doSetLb = (weight, reps) => {
  fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: weight } });
  fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: reps } });
  click('Conferma serie');
};

// Strumenti della serie: tre valori dell'account (timer di recupero, tecnica, peso suggerito), acceso se l'account non dice il contrario
describe('strumenti della serie', () => {
  const press = (plannedRows, equipment = 'bilanciere') => ({
    id: 12, exercise_id: 6, exercise_name: 'Pressa', rest: 60, muscle_group: 'gambe', equipment, planned_sets: plannedSets(0, plannedRows),
  });
  const pressDay = (exercise) => ({ id: 4, name: 'Pressa', exercises: [exercise] });
  const withDay = (day) => { responses['read_plans.php'] = () => json({ records: [{ id: 6, name: 'Pressa', is_active: true, days: [day] }] }); };
  const lastTimePress = (sets) => { responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 6, name: 'Pressa', sets }] }] }); };
  // Più sessioni dello stesso esercizio, la più recente per prima (S1, S2, ...)
  const sessionsPress = (...sessions) => {
    responses['workout_history/read.php'] = () => json({
      records: sessions.map((sets, i) => ({ id: i + 1, date: `2026-10-${String(20 - i * 3).padStart(2, '0')}`, exercises: [{ exercise_id: 6, name: 'Pressa', sets }] })),
    });
  };
  const saveAll = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
    return saveBody().workout_records.map((r) => r.intensity_technique);
  };
  const weightField = () => screen.getByLabelText('Peso (kg)');
  // La riga di testo sotto i campi (#235) e il suo «Perché?», che apre la spiegazione
  const suggestedLine = () => screen.queryByRole('group', { name: /^(Peso suggerito|Suggested weight)$/ });
  const suggestedButton = () => screen.queryByRole('button', { name: /^(Perché|Why)\?/ });
  const answerSettings = (body) => { responses['update_settings.php'] = () => json(body); };
  const settingsBody = () => {
    const call = fetchMock.mock.calls.find(([url]) => url.includes('update_settings.php'));
    return call ? JSON.parse(call[1].body) : null;
  };

  describe('timer di recupero', () => {
    it('acceso (di partenza): dopo la serie parte il recupero', async () => {
      await startDay('Push');
      doSet();
      expect(screen.getByText('Recupero')).toBeTruthy();
    });

    it('spento nell\'account: dopo la serie il recupero non parte', async () => {
      account.user = { rest_timer_enabled: false };
      await startDay('Push');
      doSet();
      expect(screen.queryByText('Recupero')).toBeNull();
      expect(screen.getByText('Serie 2 di 2')).toBeTruthy();
    });
  });

  describe('tecnica spenta', () => {
    const rows = [{ min: 8, max: 8 }, { min: 6, max: 6, technique: 'Rest Pause' }];

    it('con la tecnica accesa la scheda la preseleziona sulla serie che la prevede (controllo)', async () => {
      withDay(pressDay(press(rows)));
      await startDay('Pressa');
      doSet('50', '8');
      click('Salta timer');
      expect(shownTechnique()).toBe('Rest pause');
    });

    it('la riga non compare e le serie si salvano senza tecnica, anche se la scheda ne prevede una', async () => {
      account.user = { focus_tools: { technique: false } };
      withDay(pressDay(press(rows)));
      await startDay('Pressa');
      expect(techniqueRow()).toBeNull();
      doSet('50', '8');
      click('Salta timer');
      expect(techniqueRow()).toBeNull();
      doSet('50', '6');
      expect(await saveAll()).toEqual(['', '']);
    });

    it('ripresa della bozza: nessuna riga e la serie dopo si salva senza tecnica', async () => {
      account.user = { focus_tools: { technique: false } };
      const day = pressDay(press(rows));
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ...savedDraft, activePlan: { id: 6, name: 'Pressa', days: [day] }, selectedDay: day, selectedDayId: 4,
        completedSets: { 12: [{ setNumber: 1, weight: 50, reps: '8', intensity_technique: '' }] }, currentSetIndex: 1,
      }));
      await mount();
      click('Riprendi allenamento');
      expect(techniqueRow()).toBeNull();
      doSet('50', '6');
      expect(await saveAll()).toEqual(['', '']);
    });

    it('cambio di esercizio: la riga non compare nemmeno sul nuovo esercizio', async () => {
      account.user = { focus_tools: { technique: false } };
      withDay({ id: 4, name: 'Pressa', exercises: [press([{ min: 8, max: 8, technique: 'Rest Pause' }]), { ...fly, planned_sets: plannedSets(0, [{ min: 8, max: 8, technique: 'Myo-Reps' }]) }] });
      await startDay('Pressa');
      doSet('50', '8');
      await advance(1);
      expect(screen.getByRole('heading', { level: 1, name: 'Croci' })).toBeTruthy();
      expect(techniqueRow()).toBeNull();
      doSet('20', '8');
      expect(await saveAll()).toEqual(['', '']);
    });

    it('«Ultima volta» e serie fatte mostrano ancora le tecniche già registrate', async () => {
      account.user = { focus_tools: { technique: false } };
      withDay(pressDay(press(rows)));
      lastTimePress([{ weight: 50, reps: '8', intensity_technique: 'Rest Pause' }]);
      await startDay('Pressa');
      expect(within(screen.getByRole('list')).getByText('Rest pause')).toBeTruthy();
    });
  });

  describe('peso suggerito acceso', () => {
    // Con lo strumento «Dischi» acceso, su un bilanciere la riga dei dischi prende il posto di quella di #235 (vedi «la riga sotto i campi»
    // in WorkoutPhase.test.jsx): qui lo strumento è spento, così la riga di #235 e la sua spiegazione si provano come prima
    beforeEach(() => { account.user = { focus_tools: { plates: false } }; });
    const rows = [{ min: 8, max: 8 }, { min: 8, max: 8 }];
    const haveLastTime = () => { withDay(pressDay(press(rows))); lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }]); };
    const nextSet = () => { click('Salta timer'); };
    const restNextLine = () => screen.getByTestId('rest-next-set').textContent;
    const openExplanation = async () => {
      fireEvent.click(suggestedButton());
      await advance(300);
      return screen.getByRole('dialog', { name: 'Peso suggerito' });
    };

    it('testo al 200%: la finestra spezza le parole lunghe', async () => {
      haveLastTime();
      await startDay('Pressa');
      const dialog = await openExplanation();
      expect(getComputedStyle(dialog).overflowWrap).toBe('anywhere');
    });

    it('testo al 200%: «Non suggerire più» e «Ok» vanno a capo interi con la finestra stretta, a 100% restano in riga', async () => {
      haveLastTime();
      await startDay('Pressa');
      const dialog = await openExplanation();
      const actions = screen.getByRole('button', { name: 'Ok' }).parentElement;
      expect(actions.contains(screen.getByRole('button', { name: 'Non suggerire più' }))).toBe(true);
      expect(isInlineContainer(dialog.closest('.MuiDialog-root'))).toBe(true);
      expect(wrapsOnlyInNarrowContainer(actions)).toBe(true);
    });

    it('obiettivo raggiunto: «+2,5 kg rispetto all\'ultima volta» sotto i campi, col campo già precompilato', async () => {
      haveLastTime();
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
      expect(weightField().value).toBe('62.5');
      expect(parseInt(getComputedStyle(suggestedButton()).minHeight, 10)).toBeGreaterThanOrEqual(44);
    });

    it('peso scritto diverso: «Suggerito 62,5 kg · Usa · Perché?»; «Usa» riscrive il suggerito nel campo e la riga torna alla prima forma', async () => {
      haveLastTime();
      await startDay('Pressa');
      fireEvent.change(weightField(), { target: { value: '60' } });
      expect(suggestedLine().textContent).toBe('Suggerito 62,5\u00a0kg · Usa · Perché?');
      fireEvent.change(weightField(), { target: { value: '' } });
      expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
      fireEvent.change(weightField(), { target: { value: '60' } });
      click('Usa 62,5\u00a0kg');
      expect(weightField().value).toBe('62.5');
      expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
      expect(screen.queryByRole('button', { name: /^Usa / })).toBeNull();
      // «Usa» è sparito: il fuoco è su «Perché?», non sulla pagina
      expect(document.activeElement).toBe(suggestedButton());
    });

    it('«Usa» dopo un peso scritto a mano: la serie si salva con il peso suggerito', async () => {
      haveLastTime();
      await startDay('Pressa');
      fireEvent.change(weightField(), { target: { value: '55' } });
      click('Usa 62,5\u00a0kg');
      fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
      click('Conferma serie');
      nextSet();
      doSet('62.5', '8');
      expect(await saveAll()).toEqual(['', '']);
      expect(saveBody().workout_records.map((r) => r.weight)).toEqual([62.5, 62.5]);
    });

    it('«Usa» in libbre: il campo è in lb e la serie si salva con i kg esatti del suggerito, non riletti dalle libbre', async () => {
      account.weightUnit = 'lb';
      withDay(pressDay(press(rows)));
      const missed = (weight) => [{ weight, reps: '7' }, { weight, reps: '7' }];
      sessionsPress([{ weight: 90, reps: '8' }, { weight: 90, reps: '8' }], missed(100), missed(100), missed(100));
      await startDay('Pressa');
      const field = screen.getByLabelText('Peso (lb)');
      expect(suggestedLine().textContent).toBe('↑ Torna a 220,5\u00a0lb · Perché?');
      fireEvent.change(field, { target: { value: '200' } });
      expect(suggestedLine().textContent).toBe('Suggerito 220,5\u00a0lb · Usa · Perché?');
      click('Usa 220,5\u00a0lb');
      expect(field.value).toBe('220.5');
      fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
      click('Conferma serie');
      nextSet();
      fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
      click('Conferma serie');
      expect(await saveAll()).toEqual(['', '']);
      expect(saveBody().workout_records.map((r) => r.weight)).toEqual([100, 100]);
    });

    it('obiettivo non raggiunto in una serie del blocco: «Resta a 60 kg» su tutte, col campo a 60', async () => {
      withDay(pressDay(press(rows)));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '7' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
      expect(weightField().value).toBe('60');
      doSet('60', '8');
      nextSet();
      expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
    });

    it('macchina: «Sali di uno scatto» senza numero e il campo resta vuoto: il peso lo scrive l\'utente', async () => {
      withDay(pressDay(press(rows, 'macchina')));
      lastTimePress([{ weight: 40, reps: '8' }, { weight: 40, reps: '8' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('↑ Sali di uno scatto · Perché?');
      expect(weightField().value).toBe('');
    });

    it('in inglese la riga dice «Go up a notch»', async () => {
      withDay(pressDay(press(rows, 'macchina')));
      lastTimePress([{ weight: 40, reps: '8' }, { weight: 40, reps: '8' }]);
      await startDay('Pressa');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(suggestedLine().textContent).toBe('↑ Go up a notch · Why?');
    });

    it('in inglese la riga dice la differenza: «+2.5 kg vs last time»', async () => {
      haveLastTime();
      await startDay('Pressa');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(suggestedLine().textContent).toBe('↑ +2.5\u00a0kg vs last time · Why?');
    });

    it('in inglese la riga dice «Same weight as last time»', async () => {
      withDay(pressDay(press(rows)));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '7' }]);
      await startDay('Pressa');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(suggestedLine().textContent).toBe('= Same weight as last time · Why?');
    });

    describe('top set e back-off (100 x 5, poi 85 x 8, 85 x 8)', () => {
      const topAndBackoff = () => {
        withDay(pressDay(press([{ min: 5, max: 5 }, { min: 8, max: 8 }, { min: 8, max: 8 }])));
        lastTimePress([{ weight: 100, reps: '5' }, { weight: 85, reps: '8' }, { weight: 85, reps: '8' }]);
      };

      it('ogni blocco ha il suo peso: la serie 1 sale a 102,5, la 2 a 87,5, e il recupero dice lo stesso peso del campo', async () => {
        topAndBackoff();
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('102.5');
        doSet('102.5', '5');
        expect(restNextLine()).toContain('87,5\u00a0kg');
        nextSet();
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('87.5');
      });

      it('la serie dello stesso blocco riparte dal peso appena usato, anche se diverso dal suggerito', async () => {
        topAndBackoff();
        await startDay('Pressa');
        doSet('100', '5');
        nextSet();
        doSet('85', '8');
        nextSet();
        expect(weightField().value).toBe('85');
        expect(suggestedLine().textContent).toBe('Suggerito 87,5\u00a0kg · Usa · Perché?');
      });
    });

    describe('primo cambio di schema: l\'ultima volta 3 x 8 a 60, oggi top set da 5 e due back-off da 8 (#219)', () => {
      const schemaPlan = () => pressDay(press([{ min: 5, max: 5 }, { min: 8, max: 8 }, { min: 8, max: 8 }]));
      const schemaChange = () => {
        withDay(schemaPlan());
        lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }, { weight: 60, reps: '8' }]);
      };

      it('il back-off non eredita il peso del top set: il campo e il recupero dicono il suggerito; il secondo back-off eredita il primo', async () => {
        schemaChange();
        await startDay('Pressa');
        doSet('70', '5');
        expect(restNextLine()).toContain('62,5\u00a0kg');
        nextSet();
        expect(weightField().value).toBe('62.5');
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        doSet('55', '8');
        expect(restNextLine()).toContain('55\u00a0kg');
        nextSet();
        expect(weightField().value).toBe('55');
      });

      it('«Salta serie» sul primo back-off: il secondo non eredita il peso del top set', async () => {
        schemaChange();
        await startDay('Pressa');
        doSet('70', '5');
        nextSet();
        await chooseAction('Salta serie');
        expect(screen.getByText('Serie 3 di 3')).toBeTruthy();
        expect(weightField().value).toBe('62.5');
      });

      it('ripresa della bozza con il top set fatto: il campo del back-off parte dal suggerito', async () => {
        schemaChange();
        const day = schemaPlan();
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          ...savedDraft, activePlan: { id: 6, name: 'Pressa', days: [day] }, selectedDay: day, selectedDayId: 4,
          completedSets: { 12: [{ setNumber: 1, weight: 70, reps: '5', intensity_technique: '' }] }, currentSetIndex: 1,
        }));
        await mount();
        click('Riprendi allenamento');
        await advance(0);
        expect(weightField().value).toBe('62.5');
      });
    });

    describe('dove si arriva a una serie: stesso blocco già fatto, altrimenti suggerito, altrimenti vuoto', () => {
      const day100 = (rowsMin) => {
        withDay(pressDay(press(rowsMin.map((min) => ({ min, max: min })))));
      };

      it('salto di una serie: la serie dopo, di un altro blocco, parte dal suo suggerito e non dal peso della serie saltata', async () => {
        day100([5, 5, 8]);
        lastTimePress([{ weight: 100, reps: '5' }, { weight: 100, reps: '5' }, { weight: 85, reps: '8' }]);
        await startDay('Pressa');
        doSet('102.5', '5');
        nextSet();
        await chooseAction('Salta serie');
        expect(screen.getByText('Serie 3 di 3')).toBeTruthy();
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('87.5');
      });

      it('salto di una serie dello stesso blocco: la serie dopo riparte dal peso con cui hai fatto la prima', async () => {
        day100([5, 5, 5]);
        lastTimePress([{ weight: 100, reps: '5' }, { weight: 100, reps: '5' }, { weight: 100, reps: '5' }]);
        await startDay('Pressa');
        doSet('101', '5');
        nextSet();
        await chooseAction('Salta serie');
        expect(weightField().value).toBe('101');
      });

      const resumeWith = async (completed, currentSetIndex) => {
        const day = pressDay(press([{ min: 5, max: 5 }, { min: 5, max: 5 }, { min: 8, max: 8 }]));
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          ...savedDraft, activePlan: { id: 6, name: 'Pressa', days: [day] }, selectedDay: day, selectedDayId: 4,
          completedSets: { 12: completed }, currentSetIndex,
        }));
        await mount();
        click('Riprendi allenamento');
        await advance(0);
      };

      it('ripresa della bozza, serie dello stesso blocco già fatta: il campo parte dal peso con cui l\'hai fatta', async () => {
        withDay(pressDay(press([{ min: 5, max: 5 }, { min: 5, max: 5 }, { min: 8, max: 8 }])));
        lastTimePress([{ weight: 100, reps: '5' }, { weight: 100, reps: '5' }, { weight: 85, reps: '8' }]);
        await resumeWith([{ setNumber: 1, weight: 101, reps: '5', intensity_technique: '' }], 1);
        expect(suggestedLine().textContent).toBe('Suggerito 102,5\u00a0kg · Usa · Perché?');
        expect(weightField().value).toBe('101');
      });

      it('ripresa della bozza, nessuna serie dello stesso blocco: il campo parte dal peso suggerito, come il bottone', async () => {
        withDay(pressDay(press([{ min: 5, max: 5 }, { min: 5, max: 5 }, { min: 8, max: 8 }])));
        lastTimePress([{ weight: 100, reps: '5' }, { weight: 100, reps: '5' }, { weight: 85, reps: '8' }]);
        await resumeWith([{ setNumber: 1, weight: 102.5, reps: '5', intensity_technique: '' }, { setNumber: 2, weight: 102.5, reps: '5', intensity_technique: '' }], 2);
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('87.5');
      });
    });

    describe('scarico dopo uno stallo (#215)', () => {
      const missed = (weight) => [{ weight, reps: '7' }, { weight, reps: '7' }]; // 8 x 8 chiesto: mancato
      const stall100 = () => sessionsPress(missed(100), missed(100), missed(100));

      it('stallo di tre sessioni a 100 kg col bilanciere: «Scarica a 90 kg», il campo parte da 90 e la serie dopo da quanto hai usato', async () => {
        withDay(pressDay(press(rows)));
        stall100();
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↓ \u221210\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('90');
        expect(parseInt(getComputedStyle(suggestedButton()).minHeight, 10)).toBeGreaterThanOrEqual(44);
        doSet('87.5', '8');
        expect(restNextLine()).toContain('87,5\u00a0kg');
        nextSet();
        expect(weightField().value).toBe('87.5');
      });

      it('la finestra spiega lo scarico con il numero', async () => {
        withDay(pressDay(press(rows)));
        stall100();
        await startDay('Pressa');
        fireEvent.click(suggestedButton());
        await advance(300);
        const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
        expect(within(dialog).getByText('Nelle ultime tre sessioni a 100 kg non hai raggiunto l\'obiettivo. Per oggi scendi a 90 kg, la prossima volta torni a 100 kg.')).toBeTruthy();
      });

      it('con la macchina: «Scarica di uno o due scatti», il campo parte vuoto e la serie dopo da quanto hai usato', async () => {
        withDay(pressDay(press(rows, 'macchina')));
        sessionsPress(missed(40), missed(40), missed(40));
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↓ Scarica di uno o due scatti · Perché?');
        expect(weightField().value).toBe('');
        fireEvent.click(suggestedButton());
        await advance(300);
        expect(within(screen.getByRole('dialog', { name: 'Peso suggerito' })).getByText('Nelle ultime tre sessioni a 40 kg non hai raggiunto l\'obiettivo. Per oggi scendi di uno o due scatti, la prossima volta torni a 40 kg.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Ok' }));
        await advance(300);
        doSet('35', '8');
        nextSet();
        expect(weightField().value).toBe('35');
      });

      it('la volta dopo lo scarico: «Torna a 100 kg», col campo a 100, anche se lo scarico è andato a segno', async () => {
        withDay(pressDay(press(rows)));
        sessionsPress([{ weight: 90, reps: '8' }, { weight: 90, reps: '8' }], missed(100), missed(100), missed(100));
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↑ Torna a 100\u00a0kg · Perché?');
        expect(weightField().value).toBe('100');
        fireEvent.click(suggestedButton());
        await advance(300);
        expect(within(screen.getByRole('dialog', { name: 'Peso suggerito' })).getByText('Dopo tre sessioni a 100 kg senza raggiungere l\'obiettivo, l\'ultima volta hai usato meno peso. Oggi torna a 100 kg.')).toBeTruthy();
      });

      it('«Torna a» ha il numero anche con la macchina, e il campo parte da quel peso', async () => {
        withDay(pressDay(press(rows, 'macchina')));
        sessionsPress([{ weight: 30, reps: '8' }, { weight: 30, reps: '8' }], missed(40), missed(40), missed(40));
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↑ Torna a 40\u00a0kg · Perché?');
        expect(weightField().value).toBe('40');
      });

      it('«Torna a 100 kg» sul top set: la serie dopo, di un altro blocco, parte dal suo suggerito (92,5) e non dal 100 appena fatto', async () => {
        withDay(pressDay(press([{ min: 5, max: 5 }, { min: 5, max: 5 }, { min: 5, max: 5 }])));
        const stalled = [{ weight: 100, reps: '4' }, { weight: 87.5, reps: '5' }, { weight: 87.5, reps: '5' }];
        sessionsPress([{ weight: 90, reps: '5' }, { weight: 90, reps: '5' }, { weight: 90, reps: '5' }], stalled, stalled, stalled);
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↑ Torna a 100\u00a0kg · Perché?');
        expect(weightField().value).toBe('100');
        doSet('100', '5');
        expect(restNextLine()).toContain('92,5\u00a0kg');
        nextSet();
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('92.5');
      });

      it('due sole sessioni mancate: resta, come prima', async () => {
        withDay(pressDay(press(rows)));
        sessionsPress(missed(100), missed(100));
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
      });

      it('in libbre il numero è nell\'unità dell\'account: 100 lb → «Scarica a 90 lb»', async () => {
        account.weightUnit = 'lb';
        withDay(pressDay(press(rows)));
        sessionsPress(missed(45.36), missed(45.36), missed(45.36));
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↓ \u221210\u00a0lb rispetto all\'ultima volta · Perché?');
        expect(screen.getByLabelText('Peso (lb)').value).toBe('90');
      });

      it('in inglese: riga e spiegazioni', async () => {
        withDay(pressDay(press(rows)));
        stall100();
        await startDay('Pressa');
        await act(async () => { await i18n.changeLanguage('en'); });
        expect(suggestedLine().textContent).toBe('↓ \u221210\u00a0kg vs last time · Why?');
        fireEvent.click(suggestedButton());
        await advance(300);
        expect(within(screen.getByRole('dialog', { name: 'Suggested weight' })).getByText('You missed the target in your last three sessions at 100 kg. For today, go down to 90 kg; next time you go back to 100 kg.')).toBeTruthy();
      });

      it('in inglese, senza numero: riga e spiegazione', async () => {
        withDay(pressDay(press(rows, 'macchina')));
        sessionsPress(missed(40), missed(40), missed(40));
        await startDay('Pressa');
        await act(async () => { await i18n.changeLanguage('en'); });
        expect(suggestedLine().textContent).toBe('↓ Deload one or two steps · Why?');
        fireEvent.click(suggestedButton());
        await advance(300);
        expect(within(screen.getByRole('dialog', { name: 'Suggested weight' })).getByText('You missed the target in your last three sessions at 40 kg. For today, go down one or two steps; next time you go back to 40 kg.')).toBeTruthy();
      });

      it('in inglese al ritorno: «Back to 100 kg»', async () => {
        withDay(pressDay(press(rows)));
        sessionsPress([{ weight: 90, reps: '8' }, { weight: 90, reps: '8' }], missed(100), missed(100), missed(100));
        await startDay('Pressa');
        await act(async () => { await i18n.changeLanguage('en'); });
        expect(suggestedLine().textContent).toBe('↑ Back to 100\u00a0kg · Why?');
        fireEvent.click(suggestedButton());
        await advance(300);
        expect(within(screen.getByRole('dialog', { name: 'Suggested weight' })).getByText('After three sessions at 100 kg without reaching the target, last time you went lighter. Today, go back to 100 kg.')).toBeTruthy();
      });

      it('ripresa della bozza con la prima serie fatta a 87,5: il campo parte da quel peso, il bottone dice ancora lo scarico', async () => {
        withDay(pressDay(press(rows)));
        stall100();
        const day = pressDay(press(rows));
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          ...savedDraft, activePlan: { id: 6, name: 'Pressa', days: [day] }, selectedDay: day, selectedDayId: 4,
          completedSets: { 12: [{ setNumber: 1, weight: 87.5, reps: '8', intensity_technique: '' }] }, currentSetIndex: 1,
        }));
        await mount();
        click('Riprendi allenamento');
        await advance(0);
        expect(suggestedLine().textContent).toBe('Suggerito 90\u00a0kg · Usa · Perché?');
        expect(weightField().value).toBe('87.5');
      });
    });

    describe('ripresa della bozza prima che arrivi lo storico', () => {
      const LAST_SETS = [{ weight: 100, reps: '5' }, { weight: 100, reps: '5' }, { weight: 85, reps: '8' }];
      // Bozza sul primo esercizio con la risposta dello storico trattenuta: «Riprendi» compare subito e si può toccare prima.
      // `outcome`: 'arriva' (lo storico di `historyOf`, di default la pressa, con le serie `lastSets`), 'altro' (arriva ma senza
      // questo esercizio), '404' (risposta non riuscita: storico non letto), 'rete' (la richiesta fallisce: storico non letto). `lastSets` sono le serie dell'ultima volta: per il corpo libero
      // vanno passate (con zavorra) perché LAST_SETS è un bilanciere. `earlier`: le sessioni prima di `lastSets`, la più recente per prima. `after`: altri esercizi del giorno dopo la pressa.
      // Restituisce `settle` (la risposta arriva) e `historyJson` (spia di `json()` della risposta, se c'è).
      const held = async ({
        rows = [{ min: 5, max: 5 }, { min: 5, max: 5 }, { min: 8, max: 8 }], equipment = 'bilanciere', completed = [], currentSetIndex = 0,
        outcome = 'arriva', resume = true, lastSets = LAST_SETS, earlier = [], after = [], historyOf = outcome === 'arriva' ? 6 : 99,
      } = {}) => {
        let settle;
        let historyJson = null;
        const answer = new Promise((resolve, reject) => {
          settle = () => {
            if (outcome === 'rete') { reject(new Error('rete')); return; }
            const records = [lastSets, ...earlier].map((sets, i) => ({ id: i + 1, date: `2026-10-${13 - i}`, exercises: [{ exercise_id: historyOf, name: 'Esercizio', sets }] }));
            const response = outcome === '404' ? json({}, 404) : json({ records });
            historyJson = vi.spyOn(response, 'json');
            resolve(response);
          };
        });
        responses['workout_history/read.php'] = () => answer;
        const day = { ...pressDay(press(rows, equipment)), exercises: [press(rows, equipment), ...after] };
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          ...savedDraft, activePlan: { id: 6, name: 'Pressa', days: [day] }, selectedDay: day, selectedDayId: 4,
          completedSets: { 12: completed }, currentSetIndex,
        }));
        await mount();
        if (resume) {
          click('Riprendi allenamento');
          await advance(0);
        }
        return { settle, historyJson: () => historyJson };
      };
      const arrive = async (settle) => { settle(); await advance(0); };
      const done = (setNumber, weight) => ({ setNumber, weight, reps: '5', intensity_technique: '' });
      const bodyweight = { rows: [{ min: 8, max: 8 }, { min: 8, max: 8 }], equipment: 'corpo_libero', lastSets: [{ weight: 10, reps: '8' }, { weight: 10, reps: '8' }] };
      // Una serie fatta con il campo peso com'è («0»), poi «Salta timer»: la sessione è già alla serie dopo
      const confirmFirstSet = () => {
        fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
        click('Conferma serie');
        click('Salta timer');
      };

      it('quando lo storico arriva il campo ancora intatto parte dal peso della serie dello stesso blocco', async () => {
        const { settle } = await held({ completed: [done(1, 101)], currentSetIndex: 1 });
        expect(suggestedLine()).toBeNull();
        await arrive(settle);
        expect(suggestedLine().textContent).toBe('Suggerito 102,5\u00a0kg · Usa · Perché?');
        expect(weightField().value).toBe('101');
      });

      it('quando lo storico arriva il campo ancora intatto parte dal peso suggerito', async () => {
        const { settle } = await held({ completed: [done(1, 102.5), done(2, 102.5)], currentSetIndex: 2 });
        await arrive(settle);
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('87.5');
      });

      it('stallo di tre sessioni: quando lo storico arriva il campo ancora intatto parte dal peso dello scarico', async () => {
        const missed = [{ weight: 100, reps: '7' }, { weight: 100, reps: '7' }];
        const { settle } = await held({ rows: [{ min: 8, max: 8 }, { min: 8, max: 8 }], lastSets: missed, earlier: [missed, missed] });
        expect(suggestedLine()).toBeNull();
        await arrive(settle);
        expect(suggestedLine().textContent).toBe('↓ \u221210\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('90');
      });

      it('se nel frattempo hai scritto un peso, l\'arrivo dello storico non lo cambia', async () => {
        const { settle } = await held({ completed: [done(1, 102.5), done(2, 102.5)], currentSetIndex: 2 });
        fireEvent.change(weightField(), { target: { value: '90' } });
        await arrive(settle);
        expect(suggestedLine().textContent).toBe('Suggerito 87,5\u00a0kg · Usa · Perché?');
        expect(weightField().value).toBe('90');
      });

      // Le promesse si risolvono ma React non ha ancora disegnato lo storico: il momento fra l'arrivo e il render.
      // Solo microtask, senza avanzare i timer. RISCHIO: se il caricamento prende un `await` in più, 40 giri possono non
      // bastare e il test passerebbe anche senza la correzione: per accorgersene si toglie il `finally` di loadInitialData
      // (o si alza `initialLoadDone` in anticipo) e il test deve diventare rosso. La guardia sotto prova almeno che
      // `json()` della risposta è già stato letto.
      it('«Riprendi» toccato fra l\'arrivo dello storico e il suo render: il campo parte dal suggerito', async () => {
        const { settle, historyJson } = await held({ resume: false });
        settle();
        for (let i = 0; i < 40; i += 1) await Promise.resolve();
        expect(historyJson()).toHaveBeenCalled();
        click('Riprendi allenamento');
        await advance(0);
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
        expect(weightField().value).toBe('102.5');
      });

      it('storico non letto (risposta 404): il campo resta com\'era, dentro l\'allenamento nessun avviso e il Focus va avanti', async () => {
        const { settle } = await held({ outcome: '404' });
        const before = weightField().value;
        await arrive(settle);
        expect(weightField().value).toBe(before);
        expect(suggestedLine()).toBeNull();
        expect(screen.queryByText(DATA_MISSING)).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
        doSet('60', '8');
        expect(screen.getByText('Recupero')).toBeTruthy();
      });

      it('storico non letto (rete caduta): nessun messaggio rosso né avviso dentro l\'allenamento, la sessione ripresa prosegue e il campo resta com\'era', async () => {
        const { settle } = await held({ outcome: 'rete' });
        const before = weightField().value;
        await arrive(settle);
        expect(screen.queryByText(/Errore nel caricamento dei dati/)).toBeNull();
        expect(screen.queryByText(DATA_MISSING)).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(weightField().value).toBe(before);
        expect(suggestedLine()).toBeNull();
        doSet('60', '8');
        expect(screen.getByText('Recupero')).toBeTruthy();
      });

      it('corpo libero: il «0» di partenza non toccato diventa vuoto quando lo storico dice «sali di uno scatto»', async () => {
        const { settle } = await held({ ...bodyweight, outcome: 'arriva' });
        expect(weightField().value).toBe('0');
        await arrive(settle);
        expect(suggestedLine().textContent).toBe('↑ Sali di uno scatto · Perché?');
        expect(weightField().value).toBe('');
      });

      it('corpo libero: un peso scritto da te resta anche se è uguale al «0» di partenza', async () => {
        const { settle } = await held(bodyweight);
        fireEvent.change(weightField(), { target: { value: '5' } });
        fireEvent.change(weightField(), { target: { value: '0' } });
        await arrive(settle);
        expect(weightField().value).toBe('0');
      });

      // Se dalla ripresa la sessione è andata avanti (serie confermata, serie saltata) il campo non si ricalcola più:
      // il suggerimento si vede comunque dal bottone, quando c'è
      it.each(['404', 'rete', 'altro'])('serie già confermata prima della risposta (%s): il campo della serie dopo resta «0»', async (outcome) => {
        const { settle } = await held({ ...bodyweight, outcome });
        confirmFirstSet();
        expect(weightField().value).toBe('0');
        await arrive(settle);
        expect(weightField().value).toBe('0');
      });

      // Scelta voluta: la sessione è già andata avanti (esercizio saltato), quindi il campo resta com'è e il suggerimento si legge dal bottone
      it('esercizio saltato prima della risposta: il campo del secondo esercizio resta vuoto, il suggerimento è nel bottone', async () => {
        const bench = { ...press([{ min: 8, max: 8 }, { min: 8, max: 8 }]), id: 13, exercise_id: 7, exercise_name: 'Panca' };
        const { settle } = await held({
          rows: [{ min: 8, max: 8 }, { min: 8, max: 8 }], after: [bench], historyOf: 7, lastSets: [{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }],
        });
        await chooseAction('Salta esercizio');
        expect(screen.getByRole('heading', { name: 'Panca' })).toBeTruthy();
        expect(weightField().value).toBe('');
        await arrive(settle);
        expect(weightField().value).toBe('');
        expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
      });

      it('serie saltata prima della risposta (404): il campo della serie dopo resta «0»', async () => {
        const { settle } = await held({ ...bodyweight, rows: [{ min: 8, max: 8 }, { min: 8, max: 8 }, { min: 8, max: 8 }], outcome: '404' });
        confirmFirstSet();
        await chooseAction('Salta serie');
        expect(weightField().value).toBe('0');
        await arrive(settle);
        expect(weightField().value).toBe('0');
      });
    });

    describe('corpo libero con zavorra', () => {
      const repsField = () => screen.getByLabelText('Ripetizioni');
      const confirm = () => screen.getByRole('button', { name: 'Conferma serie' });

      it('«Sali di uno scatto»: il campo parte vuoto, non 0, e la conferma aspetta il peso', async () => {
        withDay(pressDay(press([{ min: 8, max: 8 }, { min: 8, max: 8 }], 'corpo_libero')));
        lastTimePress([{ weight: 10, reps: '8' }, { weight: 10, reps: '8' }]);
        await startDay('Pressa');
        expect(suggestedLine().textContent).toBe('↑ Sali di uno scatto · Perché?');
        expect(weightField().value).toBe('');
        fireEvent.change(repsField(), { target: { value: '8' } });
        expect(confirm().disabled).toBe(true);
        fireEvent.change(weightField(), { target: { value: '12.5' } });
        expect(confirm().disabled).toBe(false);
        click('Conferma serie');
        click('Salta timer');
        expect(weightField().value).toBe('12.5');
      });

      it('senza suggerimento (nessuna zavorra l\'ultima volta) il campo parte da 0 come sempre', async () => {
        withDay(pressDay(press([{ min: 8, max: 8 }], 'corpo_libero')));
        lastTimePress([{ weight: 0, reps: '12' }]);
        await startDay('Pressa');
        expect(suggestedLine()).toBeNull();
        expect(weightField().value).toBe('0');
      });
    });

    it('«Sali di uno scatto» a un blocco nuovo: il campo parte vuoto e il recupero non mostra il peso del blocco di prima', async () => {
      withDay(pressDay(press([{ min: 5, max: 5 }, { min: 8, max: 8 }], 'macchina')));
      lastTimePress([{ weight: 100, reps: '5' }, { weight: 85, reps: '8' }]);
      await startDay('Pressa');
      doSet('105', '5');
      expect(restNextLine()).not.toMatch(/kg/);
      nextSet();
      expect(weightField().value).toBe('');
      expect(suggestedLine().textContent).toBe('↑ Sali di uno scatto · Perché?');
    });

    it('«Sali di uno scatto» nello stesso blocco: dalla seconda serie il campo segue il peso scritto alla prima', async () => {
      withDay(pressDay(press(rows, 'macchina')));
      lastTimePress([{ weight: 40, reps: '8' }, { weight: 40, reps: '8' }]);
      await startDay('Pressa');
      doSet('45', '8');
      expect(restNextLine()).toContain('45\u00a0kg');
      nextSet();
      expect(weightField().value).toBe('45');
    });

    it('la spiegazione di «Sali a»: dice il perché con i dati del blocco', async () => {
      haveLastTime();
      await startDay('Pressa');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta hai raggiunto l\'obiettivo in tutte le serie a 60 kg. Prova 62,5 kg.')).toBeTruthy();
    });

    it('spiegazione di «Sali di uno scatto»', async () => {
      withDay(pressDay(press(rows, 'macchina')));
      lastTimePress([{ weight: 40, reps: '8' }, { weight: 40, reps: '8' }]);
      await startDay('Pressa');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta hai raggiunto l\'obiettivo in tutte le serie a 40 kg. Prova lo scatto successivo del tuo attrezzo.')).toBeTruthy();
    });

    it('spiegazione di «Resta»', async () => {
      withDay(pressDay(press(rows)));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '7' }]);
      await startDay('Pressa');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta a 60 kg non hai raggiunto l\'obiettivo in tutte le serie. Resta su questo peso e punta alle ripetizioni.')).toBeTruthy();
    });

    it('scheda con più serie dell\'ultima volta (60 x 8, 60 x 8 contro 3 x 8): tutto il blocco resta, e la finestra dice che le serie sono meno', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }, { min: 8, max: 8 }, { min: 8, max: 8 }])));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
      expect(weightField().value).toBe('60');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta a 60 kg hai fatto meno serie di quelle in scheda. Resta su questo peso e completale tutte.')).toBeTruthy();
      expect(within(dialog).queryByText(/non hai raggiunto/)).toBeNull();
    });

    it('scheda con più serie e una serie fatta non raggiunta nel blocco: la finestra dice il testo normale', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }, { min: 8, max: 8 }, { min: 8, max: 8 }])));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '7' }]);
      await startDay('Pressa');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta a 60 kg non hai raggiunto l\'obiettivo in tutte le serie. Resta su questo peso e punta alle ripetizioni.')).toBeTruthy();
    });

    it('una sola serie fatta a cedimento e la mancante a 8: «Resta», non «nessun obiettivo»', async () => {
      withDay(pressDay(press([{ failure: true }, { min: 8, max: 8 }])));
      lastTimePress([{ weight: 40, reps: '15' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('L\'ultima volta a 40 kg hai fatto meno serie di quelle in scheda. Resta su questo peso e completale tutte.')).toBeTruthy();
      expect(within(dialog).queryByText(/non c'è un obiettivo/)).toBeNull();
    });

    it('in inglese la finestra dice che le serie sono meno', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }, { min: 8, max: 8 }, { min: 8, max: 8 }])));
      lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }]);
      await startDay('Pressa');
      await act(async () => { await i18n.changeLanguage('en'); });
      fireEvent.click(suggestedButton());
      await advance(300);
      expect(within(screen.getByRole('dialog')).getByText('Last time at 60 kg you did fewer sets than your plan has. Stay on this weight and complete them all.')).toBeTruthy();
    });

    it('spiegazione di una serie a cedimento: nessun criterio per salire', async () => {
      withDay(pressDay(press([{ failure: true }])));
      lastTimePress([{ weight: 40, reps: '15' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('= Stesso peso dell\'ultima volta · Perché?');
      const dialog = await openExplanation();
      expect(within(dialog).getByText('Per questa serie non c\'è un obiettivo di ripetizioni da confrontare: resta sul peso che hai usato l\'ultima volta.')).toBeTruthy();
    });

    it('in libbre il peso è nell\'unità dell\'account', async () => {
      account.weightUnit = 'lb';
      withDay(pressDay(press(rows)));
      lastTimePress([{ weight: 100, reps: '8' }, { weight: 100, reps: '8' }]);
      await startDay('Pressa');
      expect(suggestedLine().textContent).toBe('↑ +5\u00a0lb rispetto all\'ultima volta · Perché?');
      expect(screen.getByLabelText('Peso (lb)').value).toBe('225.5');
    });

    it('senza storico non c\'è', async () => {
      withDay(pressDay(press(rows)));
      await startDay('Pressa');
      expect(suggestedLine()).toBeNull();
    });

    it('corpo libero senza zavorra nell\'ultima volta: non c\'è', async () => {
      withDay(pressDay(press(rows, 'corpo_libero')));
      lastTimePress([{ weight: 0, reps: '12' }, { weight: 0, reps: '10' }]);
      await startDay('Pressa');
      expect(suggestedLine()).toBeNull();
    });

    it('in riscaldamento non c\'è e compare alla prima serie allenante', async () => {
      const squat = { ...press([{ min: 5, max: 5 }]), planned_sets: plannedSets(1, [{ min: 5, max: 5 }]) };
      withDay(pressDay(squat));
      lastTimePress([{ weight: 40, reps: '8', is_warmup: true }, { weight: 100, reps: '5' }]);
      await startDay('Pressa');
      expect(screen.getByText('Riscaldamento 1 di 1')).toBeTruthy();
      expect(suggestedLine()).toBeNull();
      doSet('40', '8');
      click('Salta timer');
      expect(suggestedLine().textContent).toBe('↑ +2,5\u00a0kg rispetto all\'ultima volta · Perché?');
    });

    it('il tocco apre la spiegazione; «Ok» la chiude e lo strumento resta acceso', async () => {
      haveLastTime();
      await startDay('Pressa');
      suggestedButton().focus();
      fireEvent.click(suggestedButton());
      await advance(300);
      const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
      expect(within(dialog).getByText('L\'ultima volta hai raggiunto l\'obiettivo in tutte le serie a 60 kg. Prova 62,5 kg.')).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Ok' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(500); });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(settingsBody()).toBeNull();
      expect(suggestedButton()).toBeTruthy();
    });

    it('«Non suggerire più» spegne lo strumento: chiamata giusta, bottone sparito, avviso con dove riaccenderlo, campo in corso intatto', async () => {
      haveLastTime();
      answerSettings({ success: true, rest_timer_enabled: true, focus_tools: { technique: true, suggested_weight: false } });
      await startDay('Pressa');
      fireEvent.change(weightField(), { target: { value: '70' } });
      fireEvent.click(suggestedButton());
      await advance(300);
      const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
      await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Non suggerire più' })); });
      // L'avviso della pagina arriva solo dopo l'uscita della finestra: prima la pagina è nascosta ai lettori di schermo
      expect(screen.queryByText('Peso suggerito spento. Si riaccende da Strumenti della serie.')).toBeNull();
      await advance(500);
      expect(settingsBody()).toEqual({ focus_tools: { suggested_weight: false } });
      expect(screen.queryByRole('dialog', { name: 'Peso suggerito' })).toBeNull();
      expect(suggestedLine()).toBeNull();
      expect(screen.getByText('Peso suggerito spento. Si riaccende da Strumenti della serie.')).toBeTruthy();
      expect(weightField().value).toBe('70');
      expect(document.activeElement).toBe(weightField());
    });

    it('l\'esercizio dopo parte con il campo vuoto', async () => {
      withDay({ id: 4, name: 'Pressa', exercises: [press([{ min: 8, max: 8 }]), { ...fly, equipment: 'manubri' }] });
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [
        { exercise_id: 6, name: 'Pressa', sets: [{ weight: 60, reps: '8' }] }, { exercise_id: 4, name: 'Croci', sets: [{ weight: 20, reps: '12' }] },
      ] }] });
      answerSettings({ success: true, rest_timer_enabled: true, focus_tools: { technique: true, suggested_weight: false } });
      await startDay('Pressa');
      fireEvent.click(suggestedButton());
      await advance(300);
      const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
      await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Non suggerire più' })); });
      await advance(500);
      doSet('60', '8');
      await advance(1);
      expect(screen.getByRole('heading', { level: 1, name: 'Croci' })).toBeTruthy();
      expect(weightField().value).toBe('');
      expect(suggestedLine()).toBeNull();
    });

    it('salvataggio fallito: lo strumento resta acceso, il bottone c\'è e l\'errore si dice', async () => {
      haveLastTime();
      responses['update_settings.php'] = () => json({ success: false }, 500);
      await startDay('Pressa');
      fireEvent.click(suggestedButton());
      await advance(300);
      const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
      await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Non suggerire più' })); });
      await advance(500);
      // L'errore si legge dentro la finestra (role alert), non nella notifica della pagina
      expect(within(screen.getByRole('dialog', { name: 'Peso suggerito' })).getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.');
      expect(screen.getAllByText('Errore nel salvataggio. Riprova.')).toHaveLength(1);
      expect(account.user?.focus_tools?.suggested_weight).not.toBe(false);
      // La spiegazione resta aperta (si può riprovare) e il bottone dietro c'è ancora
      expect(screen.getByRole('dialog', { name: 'Peso suggerito' })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Perché\?/, hidden: true })).toBeTruthy();
      // Dopo l'errore la finestra si chiude di nuovo
      expect(within(dialog).getByRole('button', { name: 'Ok' }).disabled).toBe(false);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await advance(500);
      expect(screen.queryByRole('dialog', { name: 'Peso suggerito' })).toBeNull();
    });
  });

  describe('«Non suggerire più» in volo', () => {
    beforeEach(() => { account.user = { focus_tools: { plates: false } }; });
    it('la finestra non si chiude (Esc, «Ok») e il bottone è occupato; a salvataggio finito si chiude', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }])));
      lastTimePress([{ weight: 60, reps: '8' }]);
      let finish;
      responses['update_settings.php'] = () => new Promise((resolve) => { finish = () => resolve(json({ success: true, rest_timer_enabled: true, focus_tools: { technique: true, suggested_weight: false } })); });
      await startDay('Pressa');
      fireEvent.click(suggestedButton());
      await advance(300);
      const dialog = screen.getByRole('dialog', { name: 'Peso suggerito' });
      await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Non suggerire più' })); });
      const disable = within(dialog).getByRole('button', { name: 'Non suggerire più' });
      // Occupato ma non disabilitato: il fuoco resta sul bottone; un secondo tocco non salva due volte
      expect(disable.disabled).toBe(false);
      expect(disable.getAttribute('aria-disabled')).toBe('true');
      expect(disable.getAttribute('aria-busy')).toBe('true');
      const sent = fetch.mock.calls.length;
      await act(async () => { fireEvent.click(disable); });
      expect(fetch.mock.calls.length).toBe(sent);
      expect(within(dialog).getByRole('button', { name: 'Ok' }).disabled).toBe(true);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await advance(500);
      expect(screen.getByRole('dialog', { name: 'Peso suggerito' })).toBeTruthy();
      await act(async () => { finish(); });
      await advance(500);
      expect(screen.queryByRole('dialog', { name: 'Peso suggerito' })).toBeNull();
      expect(suggestedLine()).toBeNull();
    });
  });

  describe('peso suggerito spento', () => {
    beforeEach(() => { account.user = { focus_tools: { suggested_weight: false } }; });

    it('il bottone non compare e il campo parte vuoto alla prima serie allenante', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }])));
      lastTimePress([{ weight: 60, reps: '8' }]);
      await startDay('Pressa');
      expect(suggestedLine()).toBeNull();
      expect(weightField().value).toBe('');
      // «Ultima volta» resta
      expect(screen.getByText('60 kg × 8')).toBeTruthy();
    });

    it('corpo libero: parte da 0, come senza storico', async () => {
      withDay(pressDay(press([{ min: 8, max: 8 }], 'corpo_libero')));
      lastTimePress([{ weight: 10, reps: '8' }]);
      await startDay('Pressa');
      expect(weightField().value).toBe('0');
    });
  });
});

describe('barra in alto e menu «⋯» (F3)', () => {
  const squat = {
    id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, muscle_group: 'gambe', equipment: 'bilanciere',
    planned_sets: plannedSets(1, times(3, { min: 5, max: 5 })),
  };
  const legDay = { id: 3, name: 'Gambe', exercises: [squat, fly] };
  const withLegs = () => { responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Gambe', is_active: true, days: [legDay] }] }); };
  const itemNames = () => screen.getAllByRole('menuitem').map((el) => el.getAttribute('aria-label') ?? el.textContent);
  const pro = () => { responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] }); };

  it('la barra dice «Esercizio 1 di 2» in parole', async () => {
    withLegs();
    await startDay('Gambe');
    expect(screen.getByText('Esercizio 1 di 2', { exact: false })).toBeTruthy();
    expect(screen.queryByText('1/2')).toBeNull();
  });

  it('«⋯»: nome accessibile, menu, 44 px, aria-expanded e aria-controls solo da aperto', async () => {
    withLegs();
    await startDay('Gambe');
    const more = screen.getByRole('button', { name: 'Altre azioni' });
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.getAttribute('aria-controls')).toBeNull();
    expect(getComputedStyle(more).width).toBe('44px');
    expect(getComputedStyle(more).height).toBe('44px');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('menu');
    expect(more.getAttribute('aria-controls')).toBe(menu.id);
    screen.getAllByRole('menuitem').forEach((item) => expect(parseInt(getComputedStyle(item).minHeight, 10)).toBeGreaterThanOrEqual(44));
  });

  it('i tre «Salta» e «Cambia / Aggiungi» non stanno più sotto «Conferma serie»', async () => {
    withLegs();
    await startDay('Gambe');
    ['Salta riscaldamento', 'Salta serie', 'Salta esercizio', 'Cambia esercizio (Plus)', 'Aggiungi esercizio (Plus)'].forEach((name) => {
      expect(screen.queryByRole('button', { name })).toBeNull();
    });
  });

  it('in riscaldamento: «Salta riscaldamento», «Salta esercizio», «Cambia», «Aggiungi» (senza «Salta serie»)', async () => {
    withLegs();
    await startDay('Gambe');
    openMenu();
    expect(itemNames()).toEqual(['Salta riscaldamento', 'Salta esercizio', 'Dischi', 'Cambia esercizio (Plus)', 'Aggiungi esercizio (Plus)']);
  });

  it('alla prima serie allenante: niente «Salta serie» né «Salta riscaldamento»', async () => {
    withLegs();
    await startDay('Gambe');
    await chooseAction('Salta riscaldamento');
    openMenu();
    expect(itemNames()).toEqual(['Salta esercizio', 'Dischi', 'Cambia esercizio (Plus)', 'Aggiungi esercizio (Plus)']);
  });

  it('dalla seconda serie allenante c\'è «Salta serie» e fa quello che faceva il bottone', async () => {
    withLegs();
    await startDay('Gambe');
    await chooseAction('Salta riscaldamento');
    doSet();
    click('Salta timer');
    openMenu();
    expect(itemNames()).toEqual(['Salta serie', 'Salta esercizio', 'Correggi una serie', 'Dischi', 'Cambia esercizio (Plus)', 'Aggiungi esercizio (Plus)']);
    fireEvent.click(menuItem('Salta serie'));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByText('Serie 3 di 3')).toBeTruthy();
  });

  it('«Salta esercizio» porta all\'esercizio dopo e il menu si chiude', async () => {
    withLegs();
    await startDay('Gambe');
    await chooseAction('Salta esercizio');
    await advance(500);
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('senza Plus: «Cambia» e «Aggiungi» hanno l\'etichetta «Plus» e aprono la finestra Plus, con il fuoco che torna a «⋯»', async () => {
    withLegs();
    await startDay('Gambe');
    openMenu();
    expect(screen.getAllByText('Plus')).toHaveLength(2);
    fireEvent.click(menuItem('Cambia esercizio (Plus)'));
    await advance(500);
    expect(screen.getByText('Funzione Plus')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ho capito' }));
    await advance(500);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
  });

  it('con Plus le voci non hanno l\'etichetta e «Aggiungi esercizio» apre la scelta dell\'esercizio', async () => {
    withLegs();
    pro();
    await startDay('Gambe');
    openMenu();
    expect(screen.queryByText('Plus')).toBeNull();
    fireEvent.click(menuItem('Aggiungi esercizio'));
    await advance(500);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Croci ai cavi')).toBeTruthy();
  });

  it('dopo una serie fatta «Cambia» resta nel menu, a testo secondario con il motivo sotto, e avvisa come prima', async () => {
    withLegs();
    pro();
    await startDay('Gambe');
    doSet();
    click('Salta timer');
    openMenu();
    const swap = menuItem('Cambia esercizio Solo prima della prima serie');
    expect(getComputedStyle(within(swap).getByText('Cambia esercizio')).opacity).toBe('1');
    expect(getComputedStyle(within(swap).getByText('Cambia esercizio')).color).not.toBe(getComputedStyle(menuItem('Salta esercizio')).color);
    expect(within(swap).getByText('Solo prima della prima serie')).toBeTruthy();
    fireEvent.click(swap);
    await advance(500);
    expect(screen.getByText('Puoi cambiare l\'esercizio solo prima di aver fatto una serie')).toBeTruthy();
  });

  it('«Cambia» ha aria-disabled solo quando il cambio non è disponibile, e il tocco avvisa lo stesso', async () => {
    withLegs();
    pro();
    await startDay('Gambe');
    openMenu();
    expect(menuItem('Cambia esercizio').getAttribute('aria-disabled')).toBeNull();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await advance(500);
    doSet();
    click('Salta timer');
    openMenu();
    const swap = menuItem('Cambia esercizio Solo prima della prima serie');
    expect(swap.getAttribute('aria-disabled')).toBe('true');
    expect(swap.hasAttribute('disabled')).toBe(false);
    // Con le frecce la voce si raggiunge lo stesso: è da lì che si legge perché non è disponibile
    const before = menuItem('Dischi');
    before.focus();
    fireEvent.keyDown(before, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(swap);
    fireEvent.click(swap);
    await advance(500);
    expect(screen.getByText('Puoi cambiare l\'esercizio solo prima di aver fatto una serie')).toBeTruthy();
  });

  it('senza Plus «Cambia» non è mai aria-disabled: il tocco apre la finestra Plus', async () => {
    withLegs();
    await startDay('Gambe');
    doSet();
    click('Salta timer');
    openMenu();
    screen.getAllByRole('menuitem').forEach((item) => expect(item.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(menuItem('Cambia esercizio (Plus)'));
    await advance(500);
    expect(screen.getByText('Funzione Plus')).toBeTruthy();
  });

  it('due tocchi di fila su «Salta esercizio» mentre il menu si chiude saltano un esercizio solo', async () => {
    await startDay('Push completo');
    openMenu();
    const skip = menuItem('Salta esercizio');
    fireEvent.click(skip);
    fireEvent.click(skip);
    await advance(500);
    expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
    expect(screen.queryByText('Riepilogo')).toBeNull();
    // Un secondo tocco registrerebbe l'esercizio saltato due volte
    expect(draft().skippedExercises).toEqual([0]);
  });

  it('Esc chiude il menu e il fuoco torna a «⋯»', async () => {
    withLegs();
    await startDay('Gambe');
    openMenu();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await advance(500);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
  });
});

describe('pallini e «Serie fatte» (F3)', () => {
  const squat = {
    id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, muscle_group: 'gambe', equipment: 'bilanciere',
    planned_sets: plannedSets(1, times(3, { min: 5, max: 5 })),
  };
  const legDay = { id: 3, name: 'Gambe', exercises: [squat] };
  const withLegs = () => { responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Gambe', is_active: true, days: [legDay] }] }); };
  const doneButton = () => screen.getByRole('button', { name: /^(Serie fatte|Sets done)/ });
  const doneDialog = () => screen.getByRole('dialog', { name: 'Serie fatte' });
  const openDone = async () => { fireEvent.click(doneButton()); await advance(500); return within(doneDialog()); };
  const closeDone = async () => { fireEvent.click(within(doneDialog()).getByRole('button', { name: 'Chiudi' })); await advance(500); };
  const row = (dialog, name) => dialog.getByRole('button', { name: new RegExp(`^${name}`) });

  describe('il bottone dei pallini', () => {
    it('è uno solo, sempre presente, con il nome che dice le serie fatte', async () => {
      await startDay('Push');
      expect(screen.getAllByRole('button', { name: /^Serie fatte/ })).toHaveLength(1);
      expect(doneButton().getAttribute('aria-label')).toBe('Serie fatte: 0 di 2');
      expect(doneButton().getAttribute('aria-haspopup')).toBe('dialog');
      expect(parseInt(getComputedStyle(doneButton()).minHeight, 10)).toBeGreaterThanOrEqual(44);
      doSet();
      click('Salta timer');
      expect(doneButton().getAttribute('aria-label').replace(/\u00a0/g, ' ')).toBe('Serie fatte: 1 di 2. 60 kg × 8');
    });

    it('con serie saltate le dice a parte, al singolare e al plurale', async () => {
      withLegs();
      await startDay('Gambe');
      await chooseAction('Salta riscaldamento');
      expect(doneButton().getAttribute('aria-label')).toBe('Serie fatte: 0 di 4, 1 saltata');
    });

    it('con due serie saltate dice «2 saltate»', async () => {
      withLegs();
      await startDay('Gambe');
      await chooseAction('Salta riscaldamento');
      doSet('60', '5');
      click('Salta timer');
      await chooseAction('Salta serie');
      expect(doneButton().getAttribute('aria-label').replace(/\u00a0/g, ' ')).toBe('Serie fatte: 1 di 4, 2 saltate. 60 kg × 5');
    });

    it('in inglese il nome è in inglese', async () => {
      await startDay('Push');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(doneButton().getAttribute('aria-label')).toBe('Sets done: 0 of 2');
    });

    it('i pallini dentro sono solo disegno, non più letti uno per uno', async () => {
      withLegs();
      await startDay('Gambe');
      expect(screen.queryAllByRole('img').filter((d) => d.getAttribute('aria-label')?.includes(', '))).toEqual([]);
      expect(screen.queryByLabelText('Riscaldamento 1, in corso')).toBeNull();
      expect(doneButton().querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(3);
      expect(screen.getByText('R1')).toBeTruthy();
    });

    it('la scheda «Serie fatte» in fondo alla pagina non c\'è più', async () => {
      await startDay('Push');
      doSet();
      expect(screen.queryByText('Serie completate')).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Serie fatte' })).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  // #223: sotto il pallino di una serie fatta, peso e ripetizioni. Una colonna per pallino: il testo della colonna è il
  // numero del pallino (da fare, in corso), vuoto (saltata, fatta senza valore), o «peso×ripetizioni» (fatta)
  describe('peso e ripetizioni sotto i pallini', () => {
    const columnEls = () => Array.from(doneButton().querySelectorAll(':scope > [aria-hidden="true"]'));
    const columns = () => columnEls().map((c) => c.textContent);
    const name = () => doneButton().getAttribute('aria-label').replace(/\u00a0/g, ' ');

    it('una serie confermata mostra «peso×ripetizioni» sotto il suo pallino, senza unità', async () => {
      await startDay('Push');
      expect(columns()).toEqual(['1', '2']);
      doSet('60', '8');
      click('Salta timer');
      expect(columns()).toEqual(['60×8', '2']);
    });

    it('il peso ha il decimale con la virgola', async () => {
      await startDay('Push');
      doSet('32.5', '10');
      click('Salta timer');
      expect(columns()).toEqual(['32,5×10', '2']);
    });

    it('saltata, in corso e da fare non hanno valore', async () => {
      withLegs();
      await startDay('Gambe');
      await chooseAction('Salta riscaldamento');
      doSet('60', '5');
      click('Salta timer');
      expect(columns()).toEqual(['', '60×5', '2', '3']);
      await chooseAction('Salta serie');
      expect(columns()).toEqual(['', '60×5', '', '3']);
    });

    it('anche il riscaldamento mostra il suo valore', async () => {
      withLegs();
      await startDay('Gambe');
      doSet('20', '10');
      click('Salta timer');
      expect(columns()).toEqual(['20×10', '1', '2', '3']);
    });

    it('a corpo libero (peso 0) restano le sole ripetizioni', async () => {
      await startDay('Push');
      doSet('0', '10');
      click('Salta timer');
      expect(columns()).toEqual(['×10', '2']);
    });

    it('un peso che nell\'unità dell\'utente si mostra «0» dà le sole ripetizioni, non «0×10»', async () => {
      account.weightUnit = 'lb';
      await startDay('Push');
      // 0,1 lb sono 0,05 kg: al quarto di libbra si mostrano 0
      doSetLb('0.1', '10');
      click('Salta timer');
      expect(columns()).toEqual(['×10', '2']);
    });

    it('in libbre il peso è in libbre, al quarto, con la virgola', async () => {
      account.weightUnit = 'lb';
      await startDay('Push');
      doSetLb('72.5', '10');
      click('Salta timer');
      expect(columns()).toEqual(['72,5×10', '2']);
    });

    it('in inglese il decimale è il punto', async () => {
      await startDay('Push');
      doSet('32.5', '10');
      click('Salta timer');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(columns()).toEqual(['32.5×10', '2']);
    });

    it('corretta una serie dalla finestra, il valore sotto il pallino si aggiorna', async () => {
      await startDay('Push');
      doSet('32', '9');
      click('Salta timer');
      expect(columns()).toEqual(['32×9', '2']);
      fireEvent.click(doneButton());
      await advance(500);
      fireEvent.click(within(doneDialog()).getByRole('button', { name: /^Serie 1/ }));
      fireEvent.change(within(doneDialog()).getByLabelText('Peso (kg)'), { target: { value: '34' } });
      fireEvent.change(within(doneDialog()).getByLabelText('Ripetizioni'), { target: { value: '8' } });
      fireEvent.click(within(doneDialog()).getByRole('button', { name: 'Salva' }));
      await closeDone();
      expect(columns()).toEqual(['34×8', '2']);
    });

    it('cambiato esercizio, i valori sono quelli dell\'esercizio in corso', async () => {
      await startDay('Push completo');
      doSet('60', '8');
      click('Salta timer');
      doSet('62.5', '6');
      await advance(500);
      expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
      expect(columns()).toEqual(['1', '2']);
      doSet('15', '12');
      click('Salta timer');
      expect(columns()).toEqual(['15×12', '2']);
    });

    it('il valore è in 13 px, 600, cifre tabulari, su una riga; il × è secondario; la colonna è larga almeno 40 px', async () => {
      await startDay('Push');
      doSet('60', '8');
      click('Salta timer');
      const column = columnEls()[0];
      const value = column.children[1];
      const style = getComputedStyle(value);
      expect([style.fontSize, style.fontWeight, style.fontVariantNumeric, style.lineHeight, style.whiteSpace])
        .toEqual(['13px', '600', 'tabular-nums', '1.2', 'nowrap']);
      expect(getComputedStyle(value).color).toBe('rgb(26, 24, 22)');
      expect(value.children).toHaveLength(1);
      expect(value.children[0].textContent).toBe('×');
      expect(getComputedStyle(value.children[0]).color).toBe('rgb(107, 102, 99)');
      expect(parseInt(getComputedStyle(column).minWidth, 10)).toBe(40);
    });

    it('le righe dei pallini sono centrate verticalmente nel bottone alto 44 px', async () => {
      await startDay('Push');
      expect(getComputedStyle(doneButton()).alignContent).toBe('center');
    });

    it('in tema scuro il valore è bianco e il × grigio secondario', async () => {
      localStorage.setItem('themeMode', 'dark');
      await startDay('Push');
      doSet('60', '8');
      click('Salta timer');
      const value = columnEls()[0].children[1];
      expect(getComputedStyle(value).color).toBe('rgb(255, 255, 255)');
      expect(getComputedStyle(value.children[0]).color).toBe('rgb(160, 160, 162)');
    });

    it('i valori sono solo disegno: aria-hidden', async () => {
      await startDay('Push');
      doSet('60', '8');
      click('Salta timer');
      expect(columnEls()).toHaveLength(2);
      expect(columnEls()[0].textContent).toBe('60×8');
    });

    describe('il nome del bottone', () => {
      it('senza serie fatte è quello di prima', async () => {
        withLegs();
        await startDay('Gambe');
        expect(name()).toBe('Serie fatte: 0 di 4');
        await chooseAction('Salta riscaldamento');
        expect(name()).toBe('Serie fatte: 0 di 4, 1 saltata');
      });

      it('dice anche i valori, nell\'ordine dei pallini', async () => {
        withLegs();
        await startDay('Gambe');
        doSet('20', '10');
        click('Salta timer');
        doSet('60', '5');
        click('Salta timer');
        expect(name()).toBe('Serie fatte: 2 di 4. 20 kg × 10, 60 kg × 5');
      });

      it('con le saltate le dice prima dei valori', async () => {
        withLegs();
        await startDay('Gambe');
        await chooseAction('Salta riscaldamento');
        doSet('60', '5');
        click('Salta timer');
        doSet('62.5', '4');
        click('Salta timer');
        expect(name()).toBe('Serie fatte: 2 di 4, 1 saltata. 60 kg × 5, 62,5 kg × 4');
      });

      it('in libbre e in inglese', async () => {
        account.weightUnit = 'lb';
        await startDay('Push');
        doSetLb('72.5', '10');
        click('Salta timer');
        await act(async () => { await i18n.changeLanguage('en'); });
        expect(name()).toBe('Sets done: 1 of 2. 72.5 lb × 10');
      });
    });
  });

  describe('la finestra', () => {
    it('senza serie fatte dice che non ce ne sono, e chiusa riporta il fuoco al bottone', async () => {
      await startDay('Push');
      const dialog = await openDone();
      expect(dialog.getByText('Ancora nessuna serie fatta in questo esercizio.')).toBeTruthy();
      expect(dialog.queryAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Chiudi']);
      await closeDone();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(doneButton());
    });

    it('elenca le serie fatte in ordine, con nome, valori e tecnica, senza le saltate', async () => {
      withLegs();
      await startDay('Gambe');
      doSet('20', '10');
      click('Salta timer');
      fireEvent.click(screen.getByRole('button', { name: 'Rest pause' }));
      doSet('60', '5');
      click('Salta timer');
      await chooseAction('Salta serie');
      const dialog = await openDone();
      const rows = dialog.getAllByRole('button').filter((b) => b.getAttribute('aria-label') !== 'Chiudi');
      expect(rows.map((b) => b.textContent.replace(/\s/g, ' '))).toEqual(['Riscaldamento 120 kg × 10', 'Serie 160 kg × 5Rest pause']);
      expect(dialog.queryByText('Serie 2')).toBeNull();
      rows.forEach((b) => expect(parseInt(getComputedStyle(b).minHeight, 10)).toBeGreaterThanOrEqual(44));
      expect(dialog.getByText('Tocca una serie per correggerla.')).toBeTruthy();
    });

    it('i valori sono nell\'unità dell\'utente', async () => {
      account.weightUnit = 'lb';
      await startDay('Push');
      doSetLb('220', '8');
      click('Salta timer');
      const dialog = await openDone();
      expect(dialog.getByText('Serie 1')).toBeTruthy();
      expect(dialog.getByText('220 lb × 8')).toBeTruthy();
    });

    it('Esc chiude la finestra e il fuoco torna ai pallini', async () => {
      await startDay('Push');
      await openDone();
      fireEvent.keyDown(doneDialog(), { key: 'Escape' });
      await advance(500);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(doneButton());
    });
  });

  it.each([
    ['light', 'rgb(255, 255, 255)', 'rgb(26, 24, 22)'],
    ['dark', 'rgb(20, 20, 22)', 'rgb(255, 255, 255)'],
  ])('in tema %s la finestra ha lo sfondo e il testo del tema, e le voci di «⋯» il colore del testo', async (mode, paper, ink) => {
    localStorage.setItem('themeMode', mode);
    await startDay('Push');
    await openDone();
    expect(getComputedStyle(doneDialog().closest('.MuiPaper-root')).backgroundColor).toBe(paper);
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Serie fatte' })).color).toBe(ink);
    await closeDone();
    openMenu();
    expect(getComputedStyle(menuItem('Salta esercizio')).color).toBe(ink);
  });

  describe('correggere una serie fatta', () => {
    const squatDraft = (sets, extra = {}) => ({
      ...savedDraft, activePlan: { id: 5, name: 'Gambe', days: [legDay] }, selectedDay: legDay, selectedDayId: 3,
      completedSets: { 11: sets }, currentSetIndex: 3, ...extra,
    });
    const benchSets = [{ setNumber: 1, weight: 62.5, reps: '8', intensity_technique: '', is_warmup: false, seconds_from_start: 300 }];
    const inDialog = () => within(doneDialog());
    const field = (label) => inDialog().getByLabelText(label);
    const save = () => fireEvent.click(inDialog().getByRole('button', { name: 'Salva' }));
    const cancel = () => fireEvent.click(inDialog().getByRole('button', { name: 'Annulla' }));
    const resume = async (draftValue) => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draftValue));
      await mount();
      click('Riprendi allenamento');
    };
    // Una serie di Panca piana (id 9) in corso nella seconda: la prima è fatta con `weight`
    const afterFirstSet = async (weight = '60', reps = '8') => {
      await startDay('Push');
      await advance(60);
      doSet(weight, reps);
      click('Salta timer');
    };
    const finishAndSave = async () => {
      doSet('70', '6');
      await act(async () => { click('Salva allenamento'); });
      await advance(0);
      return saveBody().workout_records;
    };

    it('toccare una serie la apre in modifica: gruppo col suo nome, campi con etichetta, fuoco sul peso', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      const group = inDialog().getByRole('group', { name: 'Correggi Serie 1' });
      expect(within(group).getByLabelText('Peso (kg)').value).toBe('60');
      expect(within(group).getByLabelText('Ripetizioni').value).toBe('8');
      expect(within(group).getByRole('button', { name: 'Rest pause' })).toBeTruthy();
      expect(document.activeElement).toBe(field('Peso (kg)'));
      const weight = field('Peso (kg)');
      expect(weight.getAttribute('inputmode')).toBe('decimal');
      expect([weight.getAttribute('step'), weight.getAttribute('min'), weight.getAttribute('max')]).toEqual(['0.5', '0', '999.99']);
    });

    it('peso, ripetizioni e tecnica cambiati arrivano al salvataggio, con gli stessi set_number e seconds_from_start', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      fireEvent.change(field('Peso (kg)'), { target: { value: '65' } });
      fireEvent.change(field('Ripetizioni'), { target: { value: '9' } });
      fireEvent.click(inDialog().getByRole('button', { name: 'Drop set (stripping)' }));
      save();
      await closeDone();
      expect(draft().completedSets[9][0]).toMatchObject({ weight: 65, reps: '9', intensity_technique: 'Drop Set (Stripping)', setNumber: 1, seconds_from_start: 60 });
      const records = await finishAndSave();
      expect(records.map((r) => [r.weight, r.reps, r.intensity_technique, r.set_number])).toEqual([
        [65, '9', 'Drop Set (Stripping)', 1], [70, '6', '', 2],
      ]);
      expect(records[0].seconds_from_start).toBe(60);
    });

    it('«Annulla» non cambia nulla e riporta il fuoco alla riga', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      fireEvent.change(field('Peso (kg)'), { target: { value: '99' } });
      cancel();
      expect(inDialog().queryByRole('group')).toBeNull();
      expect(document.activeElement).toBe(row(inDialog(), 'Serie 1'));
      expect(inDialog().getByText('60 kg × 8')).toBeTruthy();
      expect(draft().completedSets[9][0].weight).toBe(60);
      expect(inDialog().getByRole('status').textContent).toBe('');
    });

    it('«Salva» torna alla riga e annuncia «Serie corretta.» dentro la finestra; alla seconda correzione lo riannuncia', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      expect(inDialog().getByRole('status').textContent).toBe('');
      fireEvent.click(row(dialog, 'Serie 1'));
      fireEvent.change(field('Ripetizioni'), { target: { value: '9' } });
      save();
      expect(document.activeElement).toBe(row(inDialog(), 'Serie 1'));
      expect(inDialog().getByRole('status').textContent).toBe('Serie corretta.');
      expect(inDialog().getByText('60 kg × 9')).toBeTruthy();
      // La regione si svuota quando parte una nuova modifica: lo stesso testo viene riletto
      fireEvent.click(row(inDialog(), 'Serie 1'));
      expect(inDialog().getByRole('status').textContent).toBe('');
      save();
      expect(inDialog().getByRole('status').textContent).toBe('Serie corretta.');
    });

    it('valori non validi disabilitano «Salva»', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      const saveButton = () => inDialog().getByRole('button', { name: 'Salva' });
      expect(saveButton().disabled).toBe(false);
      fireEvent.change(field('Peso (kg)'), { target: { value: '' } });
      expect(saveButton().disabled).toBe(true);
      fireEvent.change(field('Peso (kg)'), { target: { value: '1000' } });
      expect(saveButton().disabled).toBe(true);
      fireEvent.change(field('Peso (kg)'), { target: { value: '60' } });
      fireEvent.change(field('Ripetizioni'), { target: { value: '0' } });
      expect(saveButton().disabled).toBe(true);
      fireEvent.change(field('Ripetizioni'), { target: { value: '251' } });
      expect(saveButton().disabled).toBe(true);
      fireEvent.change(field('Ripetizioni'), { target: { value: '8' } });
      expect(saveButton().disabled).toBe(false);
    });

    it('oltre 30 ripetizioni e oltre la scheda chiede conferma, come per la serie', async () => {
      await afterFirstSet();
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      fireEvent.change(field('Ripetizioni'), { target: { value: '45' } });
      save();
      expect(screen.getByText('Confermi 45 ripetizioni?')).toBeTruthy();
      expect(draft().completedSets[9][0].reps).toBe('8');
      fireEvent.click(screen.getByRole('button', { name: 'Correggi' }));
      await advance(500);
      expect(inDialog().getByRole('group', { name: 'Correggi Serie 1' })).toBeTruthy();
      expect(draft().completedSets[9][0].reps).toBe('8');
      expect(document.activeElement).toBe(field('Peso (kg)'));
      save();
      fireEvent.click(screen.getByRole('button', { name: 'Sì, confermo' }));
      await advance(500);
      expect(draft().completedSets[9][0].reps).toBe('45');
      expect(inDialog().getByRole('status').textContent).toBe('Serie corretta.');
      expect(inDialog().queryByRole('group', { name: 'Correggi Serie 1' })).toBeNull();
      expect(document.activeElement).toBe(row(inDialog(), 'Serie 1'));
    });

    it('nella finestra le tecniche stanno su due colonne (a 320 px quattro non ci stanno), nella serie su quattro', async () => {
      await resume({ ...savedDraft });
      // Quattro colonne nella serie e due nella finestra (poi meno, con il testo ingrandito: container query)
      const columns = (root) => getComputedStyle(root.getByRole('group', { name: 'Tecnica di intensità' })).gridTemplateColumns;
      expect(columns(screen)).toContain('repeat(4');
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      expect(columns(inDialog())).toContain('repeat(2');
    });

    it('corpo libero: la serie con peso 0 si apre con 0 nel campo e correggere le ripetizioni lascia il peso a 0', async () => {
      await resume({ ...savedDraft, completedSets: { 9: [{ setNumber: 1, weight: 0, reps: '8', intensity_technique: '', is_warmup: false, seconds_from_start: 300 }] } });
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      expect(field('Peso (kg)').value).toBe('0');
      fireEvent.change(field('Ripetizioni'), { target: { value: '12' } });
      save();
      expect(draft().completedSets[9][0]).toMatchObject({ weight: 0, reps: '12' });
    });

    it('una riga sola alla volta in modifica', async () => {
      withLegs();
      await startDay('Gambe');
      doSet('20', '10');
      click('Salta timer');
      doSet('60', '5');
      click('Salta timer');
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Riscaldamento 1'));
      expect(inDialog().getAllByRole('group', { name: /^Correggi/ })).toHaveLength(1);
      fireEvent.click(row(inDialog(), 'Serie 1'));
      expect(inDialog().getAllByRole('group').map((g) => g.getAttribute('aria-label')).filter((n) => n.startsWith('Correggi'))).toEqual(['Correggi Serie 1']);
    });

    it('un riscaldamento non ha la riga della tecnica e resta senza', async () => {
      withLegs();
      await startDay('Gambe');
      doSet('20', '10');
      click('Salta timer');
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Riscaldamento 1'));
      expect(inDialog().queryByRole('group', { name: 'Tecnica di intensità' })).toBeNull();
      fireEvent.change(field('Peso (kg)'), { target: { value: '25' } });
      save();
      expect(draft().completedSets[11][0]).toMatchObject({ weight: 25, intensity_technique: '', is_warmup: true });
    });

    it('con lo strumento «Tecnica» spento la riga non c\'è e la tecnica salvata resta', async () => {
      account.user = { focus_tools: { technique: false } };
      withLegs();
      await resume(squatDraft([{ setNumber: 2, weight: 60, reps: '5', intensity_technique: 'Rest Pause', is_warmup: false, seconds_from_start: 100 }], { currentSetIndex: 3 }));
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      expect(inDialog().queryByRole('group', { name: 'Tecnica di intensità' })).toBeNull();
      fireEvent.change(field('Peso (kg)'), { target: { value: '65' } });
      save();
      expect(draft().completedSets[11][0]).toMatchObject({ weight: 65, intensity_technique: 'Rest Pause' });
    });

    it('una tecnica salvata che non è tra le quattro resta finché non se ne sceglie un\'altra', async () => {
      withLegs();
      await resume(squatDraft([{ setNumber: 2, weight: 60, reps: '5', intensity_technique: 'Cluster Set', is_warmup: false, seconds_from_start: 100 }]));
      const dialog = await openDone();
      fireEvent.click(row(dialog, 'Serie 1'));
      inDialog().getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).forEach((b) => expect(b.getAttribute('aria-pressed')).toBe('false'));
      fireEvent.change(field('Ripetizioni'), { target: { value: '6' } });
      save();
      expect(draft().completedSets[11][0]).toMatchObject({ reps: '6', intensity_technique: 'Cluster Set' });
      fireEvent.click(row(inDialog(), 'Serie 1'));
      fireEvent.click(inDialog().getByRole('button', { name: 'Negative' }));
      save();
      expect(draft().completedSets[11][0].intensity_technique).toBe('Negative');
    });

    describe('il peso non toccato non cambia di un centesimo', () => {
      it('in lb: 62,5 kg resta 62,5 anche dopo una correzione delle ripetizioni', async () => {
        account.weightUnit = 'lb';
        await resume({ ...savedDraft, completedSets: { 9: benchSets } });
        const dialog = await openDone();
        fireEvent.click(row(dialog, 'Serie 1'));
        expect(field('Peso (lb)').value).toBe('137.75');
        fireEvent.change(field('Ripetizioni'), { target: { value: '9' } });
        save();
        expect(draft().completedSets[9][0]).toMatchObject({ weight: 62.5, reps: '9' });
      });

      it('in lb, se il peso si tocca, i kg vengono dalle libbre scritte', async () => {
        account.weightUnit = 'lb';
        await resume({ ...savedDraft, completedSets: { 9: benchSets } });
        const dialog = await openDone();
        fireEvent.click(row(dialog, 'Serie 1'));
        fireEvent.change(field('Peso (lb)'), { target: { value: '140' } });
        save();
        expect(draft().completedSets[9][0].weight).toBe(63.5);
      });
    });

    describe('effetti sul resto della schermata', () => {
      it('i conteggi dei pallini, «Ultima volta» e il peso già scritto nel campo della serie in corso non cambiano; il valore sotto il pallino sì', async () => {
        responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 50, reps: '10' }, { weight: 55, reps: '8' }] }] }] });
        await startDay('Push');
        doSet('60', '8');
        click('Salta timer');
        fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '70' } });
        const name = doneButton().getAttribute('aria-label').replace(/\u00a0/g, ' ');
        const last = screen.getByText('Ultima volta').parentElement.textContent;
        const dialog = await openDone();
        fireEvent.click(row(dialog, 'Serie 1'));
        fireEvent.change(field('Peso (kg)'), { target: { value: '80' } });
        save();
        await closeDone();
        expect(screen.getByLabelText('Peso (kg)').value).toBe('70');
        expect(name).toBe('Serie fatte: 1 di 2. 60 kg × 8');
        expect(doneButton().getAttribute('aria-label').replace(/\u00a0/g, ' ')).toBe('Serie fatte: 1 di 2. 80 kg × 8');
        expect(screen.getByText('Ultima volta').parentElement.textContent).toBe(last);
        expect(screen.getByText(/^Serie 2 di 2$/)).toBeTruthy();
      });
    });
  });

  describe('dal riepilogo', () => {
    const history = [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 60, reps: '8' }] }] }];
    const summaryDraft = (weight = 70) => ({
      ...savedDraft, phase: 'summary', completedSets: { 9: [
        { setNumber: 1, weight, reps: '8', intensity_technique: '', is_warmup: false, seconds_from_start: 300 },
        { setNumber: 2, weight: 50, reps: '8', intensity_technique: 'Rest Pause', is_warmup: false, seconds_from_start: 400 },
      ] },
    });
    const goSummary = async (draftValue) => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draftValue));
      await mount();
      click('Riprendi allenamento');
    };
    // Il nome porta gli spazi stretti di formatSetText: si confronta con spazi normali
    const chip = (name) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-label')?.replace(/\s/g, ' ') === name);

    it('prima del salvataggio ogni serie è un bottone con esercizio, serie e valori; dopo, senza gli id nella risposta, non lo è più', async () => {
      await goSummary(summaryDraft());
      const first = chip('Correggi Panca piana, Serie 1: 70 kg × 8');
      expect(first).toBeTruthy();
      expect(parseInt(getComputedStyle(first).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(chip('Correggi Panca piana, Serie 2: 50 kg × 8, Rest pause')).toBeTruthy();
      await act(async () => { click('Salva allenamento'); });
      await advance(0);
      expect(screen.queryAllByRole('button', { name: /^Correggi Panca/ })).toEqual([]);
      expect(screen.getByText('70 kg × 8')).toBeTruthy();
    });

    it('il tocco apre la finestra di quell\'esercizio con la serie già in modifica', async () => {
      await goSummary(summaryDraft());
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 50 kg × 8, Rest pause'));
      await advance(500);
      expect(screen.getByRole('group', { name: 'Correggi Serie 2' })).toBeTruthy();
      expect(document.activeElement).toBe(within(doneDialog()).getByLabelText('Peso (kg)'));
      expect(within(doneDialog()).getByLabelText('Peso (kg)').value).toBe('50');
    });

    it('dopo la correzione i record di peso e di volume si aggiornano e il salvataggio porta i valori corretti', async () => {
      responses['workout_history/read.php'] = () => json({ records: history });
      await goSummary(summaryDraft(70));
      const rowsToday = () => within(screen.getByRole('heading', { name: 'Record di oggi' }).closest('.MuiPaper-root')).getAllByRole('listitem').map(recordLine);
      expect(rowsToday()).toEqual(['Panca piana Record di peso: 70 kg × 8']);
      fireEvent.click(chip('Correggi Panca piana, Serie 1: 70 kg × 8'));
      await advance(500);
      fireEvent.change(within(doneDialog()).getByLabelText('Peso (kg)'), { target: { value: '55' } });
      fireEvent.click(within(doneDialog()).getByRole('button', { name: 'Salva' }));
      await closeDone();
      // Il peso non batte più lo storico; il volume è dell'esercizio intero (440 + 400 kg contro i 480 dello storico):
      // resta un record finché non scende sotto
      expect(rowsToday()).toEqual(['Panca piana Miglior volume']);
      expect(document.activeElement).toBe(chip('Correggi Panca piana, Serie 1: 55 kg × 8'));
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 50 kg × 8, Rest pause'));
      await advance(500);
      fireEvent.change(within(doneDialog()).getByLabelText('Peso (kg)'), { target: { value: '1' } });
      fireEvent.click(within(doneDialog()).getByRole('button', { name: 'Salva' }));
      await closeDone();
      expect(screen.queryByRole('heading', { name: 'Record di oggi' })).toBeNull();
      await act(async () => { click('Salva allenamento'); });
      await advance(0);
      expect(saveBody().workout_records.map((r) => [r.weight, r.reps, r.intensity_technique, r.set_number, r.seconds_from_start])).toEqual([
        [55, '8', '', 1, 300], [1, '8', 'Rest Pause', 2, 400],
      ]);
    });
  });
});

describe('recupero: ±15 s e serie successiva', () => {
  const MINUS = '15 secondi in meno';
  const PLUS = '15 secondi in più';
  const status = () => screen.getByRole('status').textContent;
  // «Restano …» senza lo spazio a larghezza zero che fa riannunciare lo stesso testo
  const leftText = () => status().replace(/\u200b/g, '');
  const ring = () => Number(screen.getByRole('progressbar', { name: 'Avanzamento del recupero' }).getAttribute('aria-valuenow'));
  const toRest = async () => { await startDay('Push'); doSet(); };
  const nextLine = () => screen.getByTestId('rest-next-set').textContent;

  it('i pulsanti mostrano «−15 s» (segno meno vero) e «+15 s»', async () => {
    await toRest();
    expect(screen.getByRole('button', { name: MINUS }).textContent).toBe('−15 s');
    expect(screen.getByRole('button', { name: PLUS }).textContent).toBe('+15 s');
  });

  it('+15 da 01:30 porta a 01:45 e il conto continua a scendere; l\'anello resta coerente', async () => {
    await toRest();
    click(PLUS);
    expect(screen.getByText('01:45')).toBeTruthy();
    expect(ring()).toBe(0);
    await advance(30);
    expect(screen.getByText('01:15')).toBeTruthy();
    expect(ring()).toBe(29);
  });

  it('−15 da 01:30 porta a 01:15', async () => {
    await toRest();
    click(MINUS);
    expect(screen.getByText('01:15')).toBeTruthy();
    expect(ring()).toBe(0);
    await advance(15);
    expect(screen.getByText('01:00')).toBeTruthy();
    expect(ring()).toBe(20);
  });

  it('−15 fino a zero prima che passi un secondo: anello pieno e annuncio della fine', async () => {
    await toRest();
    for (let i = 0; i < 6; i++) click(MINUS);
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(ring()).toBe(100);
    expect(status()).toBe('Recupero finito: puoi fare la serie successiva');
  });

  it('−15 con meno di 15 s: 00:00, la schermata resta, annuncia la fine e «−15 s» è inattivo (aria-disabled, non disabled)', async () => {
    await toRest();
    await advance(80);
    const minus = screen.getByRole('button', { name: MINUS });
    fireEvent.click(minus);
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(screen.getByText('Recupero')).toBeTruthy();
    expect(ring()).toBe(100);
    expect(status()).toBe('Recupero finito: puoi fare la serie successiva');
    expect(minus.getAttribute('aria-disabled')).toBe('true');
    expect(minus.hasAttribute('disabled')).toBe(false);
    await advance(30);
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(screen.getByText('Recupero')).toBeTruthy();
    fireEvent.click(minus);
    expect(screen.getByText('00:00')).toBeTruthy();
  });

  it('+15 a tempo scaduto: 00:15, scende, riscade e riannuncia', async () => {
    await toRest();
    await advance(90);
    expect(status()).toBe('Recupero finito: puoi fare la serie successiva');
    click(PLUS);
    expect(screen.getByText('00:15')).toBeTruthy();
    expect(leftText()).toBe('Restano 00:15');
    await advance(5);
    expect(screen.getByText('00:10')).toBeTruthy();
    expect(screen.getByRole('button', { name: MINUS }).getAttribute('aria-disabled')).toBeNull();
    await advance(10);
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(status()).toBe('Recupero finito: puoi fare la serie successiva');
  });

  it('dopo un tocco lo stato dice quanto resta, senza cambiare a ogni secondo; «Salta timer» lo svuota', async () => {
    await toRest();
    expect(status()).toBe('');
    click(PLUS);
    expect(leftText()).toBe('Restano 01:45');
    await advance(10);
    expect(leftText()).toBe('Restano 01:45');
    click(MINUS);
    expect(leftText()).toBe('Restano 01:20');
    click('Salta timer');
    expect(status()).toBe('');
  });

  it('un tocco a metà di un secondo non fa perdere il secondo in corso', async () => {
    await toRest();
    await advance(0.5);
    click(PLUS);
    expect(screen.getByText('01:45')).toBeTruthy();
    await advance(0.5);
    expect(screen.getByText('01:44')).toBeTruthy();
  });

  it('due tocchi ravvicinati si sommano', async () => {
    await toRest();
    click(PLUS);
    click(PLUS);
    expect(screen.getByText('02:00')).toBeTruthy();
    await advance(1);
    expect(screen.getByText('01:59')).toBeTruthy();
  });

  it('due tocchi che lasciano lo stesso tempo cambiano comunque il testo dello stato, così il lettore di schermo riannuncia', async () => {
    await toRest();
    click(PLUS);
    const first = status();
    expect(first).toContain('Restano 01:45');
    await advance(15);
    click(PLUS);
    expect(status()).toContain('Restano 01:45');
    expect(status()).not.toBe(first);
  });

  it('la vibrazione è solo dello scadere naturale: «−15 s» che porta a zero non vibra', async () => {
    const warning = vi.spyOn(hapticFeedback, 'warning').mockImplementation(() => {});
    onTestFinished(() => warning.mockRestore());
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [{ ...bench, planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })) }] }] }] });
    await toRest();
    await advance(80);
    click(MINUS);
    expect(screen.getByText('00:00')).toBeTruthy();
    expect(warning).not.toHaveBeenCalled();
    click('Salta timer');
    doSet();
    await advance(90);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('il recupero successivo riparte dalla durata della scheda, non da quella ritoccata', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [{ ...bench, planned_sets: plannedSets(0, times(3, { min: 8, max: 10 })) }] }] }] });
    await startDay('Push');
    doSet();
    click(PLUS);
    click('Salta timer');
    doSet();
    expect(screen.getByText('01:30')).toBeTruthy();
    expect(ring()).toBe(0);
    expect(status()).toBe('');
  });

  it('i pulsanti hanno una zona di tocco di almeno 44 px, uguali e con gli stessi colori di «Salta timer», anche in scuro', async () => {
    localStorage.setItem('themeMode', 'dark');
    await toRest();
    const minus = screen.getByRole('button', { name: MINUS });
    const plus = screen.getByRole('button', { name: PLUS });
    const skip = screen.getByRole('button', { name: 'Salta timer' });
    [minus, plus].forEach((b) => {
      expect(parseInt(getComputedStyle(b).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(getComputedStyle(b).color).toBe(getComputedStyle(skip).color);
      expect(getComputedStyle(b).borderColor).toBe(getComputedStyle(skip).borderColor);
    });
    expect(getComputedStyle(minus).width).toBe(getComputedStyle(plus).width);
  });

  it('serie successiva: peso e obiettivo, con la sola «Prossima» invariata sopra', async () => {
    await toRest();
    expect(screen.getByText('Prossima: Serie 2 di 2')).toBeTruthy();
    expect(nextLine()).toBe('60 kg × 8-10');
  });

  it('il campo della serie dopo resta vuoto dov\'era vuoto', async () => {
    await toRest();
    click('Salta timer');
    expect(screen.getByLabelText('Peso (kg)').value).toBe('');
  });

  it('in lb mostra il peso in lb', async () => {
    account.weightUnit = 'lb';
    await startDay('Push');
    fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '8' } });
    click('Conferma serie');
    expect(nextLine()).toBe('100 lb × 8-10');
  });

  it('in inglese: «Target» e i pulsanti in inglese', async () => {
    const warm = { ...bench, planned_sets: plannedSets(1, [{ min: 8, max: 10 }]) };
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [warm] }] }] });
    await startDay('Push');
    await act(async () => { await i18n.changeLanguage('en'); });
    fireEvent.change(screen.getByLabelText('Weight (kg)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Reps'), { target: { value: '10' } });
    click('Confirm set');
    expect(screen.getByRole('button', { name: '15 seconds less' })).toBeTruthy();
    expect(nextLine()).toBe('Target: 8-10');
    click('15 seconds more');
    expect(leftText()).toBe('01:45 left');
  });

  describe('con riscaldamento e corpo libero', () => {
    const withSets = (extra) => {
      const ex = { ...bench, ...extra };
      responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [ex] }] }] });
    };

    it('riscaldamento dopo riscaldamento a campo vuoto: la riga non c\'è', async () => {
      withSets({ planned_sets: plannedSets(2, [{ min: 8, max: 10 }]) });
      await startDay('Push');
      doSet('20', '10');
      expect(screen.getByText('Prossima: Riscaldamento 2 di 2')).toBeTruthy();
      expect(screen.queryByTestId('rest-next-set')).toBeNull();
    });

    it('dal riscaldamento alla prima allenante con peso suggerito: peso e obiettivo', async () => {
      withSets({ planned_sets: plannedSets(1, [{ min: 8, max: 10 }]) });
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 100, reps: '8' }] }] }] });
      await startDay('Push');
      doSet('20', '10');
      expect(nextLine()).toBe('100 kg × 8-10');
    });

    it('a cedimento: l\'obiettivo è quello della scheda', async () => {
      withSets({ planned_sets: plannedSets(0, [{ min: 8, max: 10 }, { min: 6, failure: true }]) });
      await startDay('Push');
      doSet();
      expect(nextLine()).toBe('60 kg × a cedimento (min. 6)');
    });

    it('solo il peso, senza obiettivo', async () => {
      withSets({ equipment: 'corpo_libero', planned_sets: plannedSets(2, [{ min: 8, max: 10 }]) });
      await startDay('Push');
      doSet('5', '10');
      expect(nextLine()).toBe('5\u00a0kg');
    });

    it('corpo libero senza zavorra: solo l\'obiettivo', async () => {
      withSets({ equipment: 'corpo_libero' });
      await startDay('Push');
      doSet('0', '8');
      expect(nextLine()).toBe('Obiettivo: 8-10');
    });

    it('corpo libero con zavorra: peso della zavorra e obiettivo', async () => {
      withSets({ equipment: 'corpo_libero' });
      await startDay('Push');
      doSet('5', '8');
      expect(nextLine()).toBe('5 kg × 8-10');
    });

    it('niente peso e niente obiettivo: la riga non c\'è', async () => {
      withSets({ equipment: 'corpo_libero', planned_sets: plannedSets(2, [{ min: 8, max: 10 }]) });
      await startDay('Push');
      doSet('0', '10');
      expect(screen.queryByTestId('rest-next-set')).toBeNull();
    });
  });
});

describe('riepilogo di fine allenamento (F5)', () => {
  const lastTime = (sets) => { responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets }] }] }); };
  // Bozza ferma nel riepilogo con le serie date come [peso, ripetizioni]; si riprende e si arriva alla schermata
  const goSummary = async (sets, { day = pushDay, dayId = 1 } = {}) => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      ...savedDraft, selectedDay: day, selectedDayId: dayId, phase: 'summary',
      completedSets: { 9: sets.map(([weight, reps], i) => ({ setNumber: i + 1, weight, reps, intensity_technique: '', is_warmup: false, seconds_from_start: 300 + i * 100 })) },
    }));
    await mount();
    click('Riprendi allenamento');
  };
  const saveNow = async () => {
    await act(async () => { click('Salva allenamento'); });
    await advance(0);
  };
  const recordsBox = () => screen.queryByRole('heading', { level: 2, name: /^(Record di oggi|Today's records)$/ })?.closest('.MuiPaper-root') ?? null;
  // Testo di una riga del riquadro con gli spazi stretti di formatSetText come spazi normali
  const recordRows = () => within(recordsBox()).getAllByRole('listitem').map(recordLine);

  describe('«Record di oggi»', () => {
    it('con un record di peso: titolo h2, e una riga con il nome e «Record di peso: 80 kg × 8»', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      expect(recordsBox()).not.toBeNull();
      expect(recordRows()).toEqual(['Panca piana Record di peso: 80 kg × 8']);
    });

    it('il titolo è nello stesso stile di «Dettaglio esercizi» e le righe sono una lista, non bottoni', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      const title = screen.getByRole('heading', { level: 2, name: 'Record di oggi' });
      expect(getComputedStyle(title).color).toBe(GREY);
      expect(within(recordsBox()).getByRole('list')).toBeTruthy();
      expect(within(recordsBox()).queryAllByRole('button')).toEqual([]);
      expect(within(recordsBox()).getByText('Panca piana').closest('[aria-hidden]')).toBeNull();
      expect(recordsBox().querySelector('[data-testid="EmojiEventsIcon"]').closest('[aria-hidden="true"]')).not.toBeNull();
    });

    it('ogni riga ha il nome e il testo del record su due righe, ciascuno nel suo elemento a blocco', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      const [li] = within(recordsBox()).getAllByRole('listitem');
      const name = within(li).getByText('Panca piana');
      const what = within(li).getByText('Record di peso: 80 kg × 8', { normalizer: (text) => text.replace(/\s/g, ' ').trim() });
      expect(name).not.toBe(what);
      expect(name.contains(what) || what.contains(name)).toBe(false);
      expect(getComputedStyle(name).display).toBe('block');
      expect(getComputedStyle(what).display).toBe('block');
      expect(name.parentElement).toBe(what.parentElement);
      expect(name.compareDocumentPosition(what) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(getComputedStyle(name).fontWeight).toBe('600');
      expect(getComputedStyle(what).color).toBe(GREY);
    });

    it('massimale stimato: la serie più leggera ma più lunga batte il massimale senza battere il peso', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[55, '14']]);
      expect(recordRows()).toEqual(['Panca piana Record di 1RM stimato: 55 kg × 14']);
    });

    it('ripetizioni a corpo libero: solo le ripetizioni, senza «0 kg»', async () => {
      lastTime([{ weight: 0, reps: '10' }]);
      await goSummary([[0, '15']]);
      expect(recordRows()).toEqual(['Panca piana Record di ripetizioni: 15']);
    });

    it('ripetizioni a corpo libero in lb e in inglese: niente «0 lb»', async () => {
      account.weightUnit = 'lb';
      lastTime([{ weight: 0, reps: '10' }]);
      await goSummary([[0, '15']]);
      expect(recordRows()).toEqual(['Panca piana Record di ripetizioni: 15']);
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(recordRows()).toEqual(['Panca piana Reps record: 15']);
    });

    it('solo miglior volume: «Miglior volume» senza serie', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[50, '8'], [50, '8'], [50, '8']]);
      expect(recordRows()).toEqual(['Panca piana Miglior volume']);
    });

    it('niente chip «Nuovo record» né «Miglior volume» accanto al nome nel dettaglio', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8'], [80, '8'], [80, '8']]);
      expect(screen.queryByText(/^Nuovo record/)).toBeNull();
      expect(screen.getAllByText('Panca piana')).toHaveLength(2);
      expect(screen.queryByText('Miglior volume')).toBeNull();
    });

    it('in lb per un account in lb', async () => {
      account.weightUnit = 'lb';
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      expect(recordRows()).toEqual(['Panca piana Record di peso: 176,25 lb × 8']);
    });

    it('in inglese', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(recordRows()).toEqual(['Panca piana Weight record: 80 kg × 8']);
      expect(screen.getByRole('heading', { level: 2, name: 'Today\'s records' })).toBeTruthy();
    });

    it('senza record il riquadro non c\'è, nemmeno il titolo', async () => {
      lastTime([{ weight: 100, reps: '8' }]);
      await goSummary([[80, '8']]);
      expect(screen.queryByRole('heading', { name: 'Record di oggi' })).toBeNull();
    });

    it('una riga per esercizio con record, nell\'ordine degli esercizi', async () => {
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [
        { exercise_id: 3, name: 'Panca piana', sets: [{ weight: 60, reps: '8' }] },
        { exercise_id: 4, name: 'Croci', sets: [{ weight: 20, reps: '12' }] },
      ] }] });
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ...savedDraft, selectedDay: fullDay, selectedDayId: 2, phase: 'summary',
        completedSets: {
          9: [{ setNumber: 1, weight: 70, reps: '8', intensity_technique: '', is_warmup: false }],
          10: [{ setNumber: 1, weight: 25, reps: '12', intensity_technique: '', is_warmup: false }],
        },
      }));
      await mount();
      click('Riprendi allenamento');
      expect(recordRows()).toEqual(['Panca piana Record di peso: 70 kg × 8', 'Croci Record di peso: 25 kg × 12']);
    });

    it('il riquadro c\'è prima e dopo il salvataggio', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      expect(recordsBox()).not.toBeNull();
      await saveNow();
      expect(recordRows()).toEqual(['Panca piana Record di peso: 80 kg × 8']);
    });

    it('dopo una correzione che toglie il record la riga sparisce e con lei il riquadro', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      fireEvent.click(screen.getByRole('button', { name: /^Correggi Panca piana, Serie 1/ }));
      await advance(500);
      fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Peso (kg)'), { target: { value: '50' } });
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Salva' }));
      await advance(500);
      expect(screen.queryByRole('heading', { name: 'Record di oggi' })).toBeNull();
    });
  });
  describe('serie per esercizio', () => {
    it('prima del salvataggio c\'è la riga «Tocca una serie per correggerla.»; dopo, se la risposta non ha gli id delle serie, no', async () => {
      await goSummary([[80, '8']]);
      expect(screen.getByText('Tocca una serie per correggerla.')).toBeTruthy();
      await saveNow();
      expect(screen.queryByText('Tocca una serie per correggerla.')).toBeNull();
      expect(screen.getByRole('heading', { level: 2, name: 'Dettaglio esercizi' })).toBeTruthy();
    });
  });

  describe('correggere una serie dopo il salvataggio (#172)', () => {
    const squat = { id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, muscle_group: 'gambe', planned_sets: plannedSets(1, times(3, { min: 5, max: 5 })) };
    // Esercizio aggiunto in sessione al posto di «Croci»: id testuale, come li fa buildSessionEntry
    const cables = { id: 'x-1-1', exercise_id: 20, exercise_name: 'Croci ai cavi', replaces: 'Croci', rest: 60, muscle_group: 'petto', planned_sets: plannedSets(0, times(1, { min: 12, max: 12 })) };
    const mixedDay = { id: 4, name: 'Misto', exercises: [squat, bench, cables] };
    const set = (setNumber, weight, reps, extra = {}) => ({ setNumber, weight, reps, intensity_technique: '', is_warmup: false, ...extra });
    // Panca: solo la 2ª serie (la 1ª saltata). Squat: riscaldamento, serie 1, serie 3 con tecnica (la 2ª saltata). Croci ai cavi: una serie.
    // Ordine di esecuzione (per orario della prima serie): panca, squat, cavi → record 1..5 del salvataggio
    const mixedDraft = () => ({
      ...savedDraft, activePlan: { id: 5, name: 'Misto', days: [mixedDay] }, selectedDay: mixedDay, selectedDayId: 4, phase: 'summary',
      completedSets: {
        11: [set(1, 20, '10', { is_warmup: true, seconds_from_start: 200 }), set(2, 100, '5', { seconds_from_start: 300 }), set(4, 90, '5', { intensity_technique: DROP, seconds_from_start: 400 })],
        9: [set(2, 60, '8', { seconds_from_start: 100 })],
        'x-1-1': [set(1, 30, '12', { seconds_from_start: 500 })],
      },
    });
    const SET_IDS = [101, 102, 103, 104, 105];
    const resumeMixed = async (saveResponse = { set_ids: SET_IDS }) => {
      responses['record_workout.php'] = () => json({ success: true, id: 77, ...saveResponse });
      localStorage.setItem(DRAFT_KEY, JSON.stringify(mixedDraft()));
      await mount();
      click('Riprendi allenamento');
      await saveNow();
    };
    const updateCalls = () => fetchMock.mock.calls.filter(([url]) => url.includes('update_set.php'));
    const updateBodies = () => updateCalls().map(([, init]) => JSON.parse(init.body));
    const updated = (setId, weight, reps, technique = null) => json({
      success: true, set: { id: setId, set_number: 1, weight: Number(weight).toFixed(2), reps: String(reps), intensity_technique: technique, is_warmup: false, seconds_from_start: null },
      lifetime_volume_kg: 1000,
    });
    // Il nome porta gli spazi stretti di formatSetText: si confronta con spazi normali
    const chip = (name) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-label')?.replace(/\s/g, ' ') === name);
    const dialog = () => within(screen.getByRole('dialog', { name: 'Serie fatte' }));
    const submit = () => fireEvent.click(dialog().getByRole('button', { name: 'Salva' }));
    const correct = async (chipName, weight, reps) => {
      fireEvent.click(chip(chipName));
      await advance(500);
      if (weight !== undefined) fireEvent.change(dialog().getByLabelText(/^Peso/), { target: { value: String(weight) } });
      if (reps !== undefined) fireEvent.change(dialog().getByLabelText('Ripetizioni'), { target: { value: String(reps) } });
      submit();
      await advance(0);
    };
    const closeDialog = async () => { fireEvent.click(dialog().getByRole('button', { name: 'Chiudi' })); await advance(500); };
    const rewardRows = () => screen.queryByRole('heading', { level: 2, name: /^(Streak, livello e traguardi)$/ })?.closest('.MuiPaper-root')?.textContent ?? null;

    it('con gli id nella risposta le serie restano bottoni (stesso nome e stessa altezza di prima) e la riga d\'aiuto resta', async () => {
      await resumeMixed();
      const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label')?.replace(/\s/g, ' ')).filter((n) => n?.startsWith('Correggi '));
      expect(names).toEqual([
        'Correggi Squat, Riscaldamento 1: 20 kg × 10',
        'Correggi Squat, Serie 1: 100 kg × 5',
        'Correggi Squat, Serie 3: 90 kg × 5, Drop set (stripping)',
        'Correggi Panca piana, Serie 2: 60 kg × 8',
        'Correggi Croci ai cavi, Serie 1: 30 kg × 12',
      ]);
      expect(parseInt(getComputedStyle(chip(names[0])).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(screen.getByText('Tocca una serie per correggerla.')).toBeTruthy();
    });

    it('il tocco apre «Serie fatte» di quell\'esercizio con la serie già in modifica', async () => {
      await resumeMixed();
      fireEvent.click(chip('Correggi Squat, Serie 3: 90 kg × 5, Drop set (stripping)'));
      await advance(500);
      expect(screen.getByRole('group', { name: 'Correggi Serie 3' })).toBeTruthy();
      expect(dialog().getByLabelText('Peso (kg)').value).toBe('90');
      expect(updateCalls()).toHaveLength(0);
    });

    it('«Salva» manda il set_id giusto per ogni serie: con serie saltate, riscaldamento ed esercizio aggiunto', async () => {
      await resumeMixed();
      responses['update_set.php'] = () => updated(0, 0, 0);
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65);
      await closeDialog();
      await correct('Correggi Squat, Riscaldamento 1: 20 kg × 10', 25);
      await closeDialog();
      await correct('Correggi Squat, Serie 3: 90 kg × 5, Drop set (stripping)', 95, 4);
      await closeDialog();
      await correct('Correggi Croci ai cavi, Serie 1: 30 kg × 12', 32.5);
      await closeDialog();
      await correct('Correggi Squat, Serie 1: 100 kg × 5', 105);
      expect(updateBodies()).toEqual([
        { set_id: 101, weight: 65, reps: 8, intensity_technique: '' },
        { set_id: 102, weight: 25, reps: 10, intensity_technique: '' },
        { set_id: 104, weight: 95, reps: 4, intensity_technique: DROP },
        { set_id: 105, weight: 32.5, reps: 12, intensity_technique: '' },
        { set_id: 103, weight: 105, reps: 5, intensity_technique: '' },
      ]);
      expect(updateCalls().every(([, init]) => init.method === 'POST' && init.credentials === 'include')).toBe(true);
    });

    it('riuscita: la serie prende il valore nuovo, il modulo si chiude, l\'esito è letto e il fuoco torna alla serie', async () => {
      await resumeMixed();
      responses['update_set.php'] = () => updated(101, 65, 8);
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65);
      expect(dialog().queryByRole('group', { name: 'Correggi Serie 2' })).toBeNull();
      expect(dialog().getByRole('status').textContent).toBe('Serie corretta.');
      await closeDialog();
      expect(chip('Correggi Panca piana, Serie 2: 65 kg × 8')).toBeTruthy();
      expect(chip('Correggi Panca piana, Serie 2: 60 kg × 8')).toBeUndefined();
    });

    it('«Record di oggi» e la card da condividere si ricalcolano dalla serie corretta; i premi mostrati non cambiano', async () => {
      lastTime([{ weight: 60, reps: '8' }]);
      responses['record_workout.php'] = () => json({
        success: true, id: 77, set_ids: [31], level: 3, xp_gained: 40, xp_session_awarded: true, current_streak_weeks: 2, week_completed_now: false,
      });
      account.user = { modules: { body: true, recovery: true, levels: true, groups: true, ai: true } };
      await goSummary([[80, '8']]);
      await saveNow();
      expect(recordRows()).toEqual(['Panca piana Record di peso: 80 kg × 8']);
      const rewardsBefore = rewardRows();
      expect(rewardsBefore).toContain('Livello 3');
      responses['update_set.php'] = () => updated(31, 50, 8);
      await correct('Correggi Panca piana, Serie 1: 80 kg × 8', 50);
      await closeDialog();
      expect(screen.queryByRole('heading', { name: 'Record di oggi' })).toBeNull();
      expect(rewardRows()).toBe(rewardsBefore);
      click('Condividi');
      expect(screen.getByTestId('share-records').textContent).toBe('');
    });

    it('con le lb il peso scritto va al server in kg; non toccato, i kg salvati restano identici', async () => {
      account.weightUnit = 'lb';
      await resumeMixed();
      responses['update_set.php'] = () => updated(101, 0, 0);
      await correct('Correggi Panca piana, Serie 2: 132,25 lb × 8', 150);
      await closeDialog();
      await correct('Correggi Squat, Serie 1: 220,5 lb × 5', undefined, 6);
      expect(updateBodies()).toEqual([
        { set_id: 101, weight: expect.closeTo(68.04, 2), reps: 8, intensity_technique: '' },
        { set_id: 103, weight: 100, reps: 6, intensity_technique: '' },
      ]);
    });

    it('mentre aspetta il bottone è occupato e un secondo tocco non manda un secondo invio', async () => {
      await resumeMixed();
      let finish;
      responses['update_set.php'] = () => new Promise((resolve) => { finish = () => resolve(updated(101, 65, 8)); });
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 60 kg × 8'));
      await advance(500);
      fireEvent.change(dialog().getByLabelText('Peso (kg)'), { target: { value: '65' } });
      submit();
      await advance(0);
      const button = dialog().getByRole('button', { name: 'Salva' });
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.getAttribute('aria-busy')).toBe('true');
      submit();
      await advance(0);
      expect(updateCalls()).toHaveLength(1);
      await act(async () => { finish(); });
      await advance(0);
      expect(updateCalls()).toHaveLength(1);
      expect(dialog().queryByRole('group', { name: 'Correggi Serie 2' })).toBeNull();
    });

    // Apre la correzione della Serie 2 della panca, cambia il peso e preme «Salva»: la richiesta resta in sospeso finché il test non
    // risponde con respond(risposta)
    async function startWaitingCorrection() {
      await resumeMixed();
      let resolveRequest;
      responses['update_set.php'] = () => new Promise((resolve) => { resolveRequest = resolve; });
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 60 kg × 8'));
      await advance(500);
      fireEvent.change(dialog().getByLabelText('Peso (kg)'), { target: { value: '65' } });
      submit();
      await advance(0);
      return { respond: (response) => act(async () => { resolveRequest(response); }) };
    }

    const stillOpen = async () => {
      await advance(500);
      expect(screen.getByRole('dialog', { name: 'Serie fatte' })).toBeTruthy();
      expect(updateCalls()).toHaveLength(1);
    };

    it('con la correzione in attesa «Chiudi» è occupato e non chiude la finestra', async () => {
      await startWaitingCorrection();
      const closeButton = dialog().getByRole('button', { name: 'Chiudi' });
      expect(closeButton.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(closeButton);
      await stillOpen();
    });

    it('con la correzione in attesa Esc non chiude la finestra', async () => {
      await startWaitingCorrection();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      await stillOpen();
    });

    it('con la correzione in attesa il tocco sullo sfondo non chiude la finestra', async () => {
      await startWaitingCorrection();
      // Come in un browser: il tocco sullo sfondo arriva al contenitore del Dialog (mouseDown + click sullo stesso elemento)
      const container = document.querySelector('.MuiDialog-container');
      fireEvent.mouseDown(container);
      fireEvent.click(container);
      await stillOpen();
    });

    it('con la correzione in attesa che fallisce il messaggio è nel modulo coi valori scritti e «Chiudi» torna attivo', async () => {
      const { respond } = await startWaitingCorrection();
      await respond(json({ success: false, message: 'Salvataggio non riuscito.' }, 503));
      await advance(0);
      expect(dialog().getByRole('alert').textContent).toBe('Salvataggio non riuscito.');
      expect(dialog().getByLabelText('Peso (kg)').value).toBe('65');
      expect(dialog().getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
      await closeDialog();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('riaprendo la finestra si riparte puliti: il messaggio di prima non c\'è e si apre la serie toccata', async () => {
      await resumeMixed();
      responses['update_set.php'] = () => updated(101, 65, 8);
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65);
      expect(dialog().getByRole('status').textContent).toBe('Serie corretta.');
      await closeDialog();
      fireEvent.click(chip('Correggi Squat, Serie 3: 90 kg × 5, Drop set (stripping)'));
      await advance(500);
      expect(dialog().getByRole('status').textContent).toBe('');
      expect(screen.getByRole('group', { name: 'Correggi Serie 3' })).toBeTruthy();
      expect(dialog().getByLabelText('Peso (kg)').value).toBe('90');
    });

    it('con la correzione in attesa che riesce la finestra resta aperta e poi si chiude come sempre', async () => {
      await resumeMixed();
      let finish;
      responses['update_set.php'] = () => new Promise((resolve) => { finish = () => resolve(updated(101, 65, 8)); });
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 60 kg × 8'));
      await advance(500);
      fireEvent.change(dialog().getByLabelText('Peso (kg)'), { target: { value: '65' } });
      submit();
      await advance(0);
      fireEvent.click(dialog().getByRole('button', { name: 'Chiudi' }));
      await advance(500);
      expect(screen.getByRole('dialog', { name: 'Serie fatte' })).toBeTruthy();
      await act(async () => { finish(); });
      await advance(0);
      expect(dialog().getByRole('status').textContent).toBe('Serie corretta.');
      await closeDialog();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(chip('Correggi Panca piana, Serie 2: 65 kg × 8')).toBeTruthy();
    });

    it('errore del server: il messaggio nel modulo (role=alert), il modulo resta aperto coi valori scritti e la serie non cambia', async () => {
      await resumeMixed();
      responses['update_set.php'] = () => json({ success: false, code: 'update_failed', message: 'Salvataggio non riuscito.' }, 503);
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65, 9);
      expect(dialog().getByRole('alert').textContent).toBe('Salvataggio non riuscito.');
      expect(dialog().getByLabelText('Peso (kg)').value).toBe('65');
      expect(dialog().getByLabelText('Ripetizioni').value).toBe('9');
      expect(dialog().getByRole('button', { name: 'Salva' }).getAttribute('aria-busy')).toBeNull();
      await closeDialog();
      expect(chip('Correggi Panca piana, Serie 2: 60 kg × 8')).toBeTruthy();
    });

    it('errore di rete: messaggio nel modulo, si riprova dallo stesso modulo', async () => {
      await resumeMixed();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      responses['update_set.php'] = () => { throw new TypeError('Failed to fetch'); };
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65);
      expect(dialog().getByRole('alert').textContent).toBe('Non riesco a collegarmi: la serie non è stata corretta. Riprova.');
      expect(dialog().getByLabelText('Peso (kg)').value).toBe('65');
      responses['update_set.php'] = () => updated(101, 65, 8);
      submit();
      await advance(0);
      expect(updateCalls()).toHaveLength(2);
      expect(dialog().queryByRole('alert')).toBeNull();
    });

    it('risposta senza id (o con un elenco che non torna): le serie restano testo fermo e la riga d\'aiuto non c\'è', async () => {
      for (const saveResponse of [{}, { set_ids: [] }, { set_ids: [101, 102] }, { set_ids: 'x' }]) {
        cleanup();
        localStorage.clear();
        await resumeMixed(saveResponse);
        expect(screen.queryAllByRole('button', { name: /^Correggi / })).toEqual([]);
        expect(screen.getByText('60 kg × 8')).toBeTruthy();
        expect(screen.queryByText('Tocca una serie per correggerla.')).toBeNull();
      }
    });

    it('un id mancante per una serie la lascia ferma, le altre restano toccabili', async () => {
      await resumeMixed({ set_ids: [101, null, 103, 104, 105] });
      expect(chip('Correggi Panca piana, Serie 2: 60 kg × 8')).toBeTruthy();
      expect(chip('Correggi Squat, Riscaldamento 1: 20 kg × 10')).toBeUndefined();
      expect(screen.getByText('20 kg × 10')).toBeTruthy();
      fireEvent.click(chip('Correggi Squat, Serie 1: 100 kg × 5'));
      await advance(500);
      expect(dialog().queryByText('Riscaldamento 1')).toBeNull();
      expect(dialog().getByText('Serie 3')).toBeTruthy();
    });

    it('reinvio già salvato con gli id: le serie sono toccabili e correggono la serie giusta', async () => {
      await resumeMixed({ already_saved: true, current_streak_weeks: 4, set_ids: SET_IDS });
      responses['update_set.php'] = () => updated(105, 31, 12);
      await correct('Correggi Croci ai cavi, Serie 1: 30 kg × 12', 31);
      expect(updateBodies()).toEqual([{ set_id: 105, weight: 31, reps: 12, intensity_technique: '' }]);
    });

    it('prima del salvataggio nessuna chiamata al server: la correzione è locale e immediata', async () => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(mixedDraft()));
      await mount();
      click('Riprendi allenamento');
      fireEvent.click(chip('Correggi Panca piana, Serie 2: 60 kg × 8'));
      await advance(500);
      fireEvent.change(dialog().getByLabelText('Peso (kg)'), { target: { value: '65' } });
      submit();
      await closeDialog();
      expect(chip('Correggi Panca piana, Serie 2: 65 kg × 8')).toBeTruthy();
      expect(updateCalls()).toHaveLength(0);
      expect(fetchMock.mock.calls.filter(([url]) => url.includes('record_workout.php'))).toHaveLength(0);
    });

    it('dopo il salvataggio la correzione non riscrive la bozza', async () => {
      await resumeMixed();
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
      responses['update_set.php'] = () => updated(101, 65, 8);
      await correct('Correggi Panca piana, Serie 2: 60 kg × 8', 65);
      await closeDialog();
      await advance(5);
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });
  });

  describe('blocco «Streak, livello e traguardi»', () => {
    const saveWith = async (result, sets = [[80, '8']]) => {
      responses['record_workout.php'] = () => json({ success: true, id: 77, ...result });
      await goSummary(sets);
      await saveNow();
    };
    const box = () => screen.queryByRole('heading', { level: 2, name: /^(Streak, livello e traguardi|Streak, level and achievements)$/ })?.closest('.MuiPaper-root') ?? null;
    const rows = () => within(box()).getAllByRole('listitem').map((li) => li.textContent);
    const status = () => screen.getByRole('status').textContent;
    const noLevels = () => { account.user = { modules: { body: true, recovery: true, levels: false, groups: true, ai: true } }; };

    it('prima del salvataggio non c\'è', async () => {
      await goSummary([[80, '8']]);
      expect(box()).toBeNull();
    });

    it('festa che dice già le settimane: la riga «Streak: N settimane» non si ripete', async () => {
      await saveWith({ new_longest: true, current_streak_weeks: 3 });
      expect(rows()).toEqual(['Nuovo record! 🏆 3 settimane consecutive']);
      cleanup(); localStorage.clear();
      await saveWith({ streak_milestone: true, current_streak_weeks: 4 });
      expect(rows()).toEqual(['4 settimane di fila! 🔥']);
    });

    it('«Settimana completata!» non dice le settimane: la riga della streak resta, anche con una tappa a una settimana', async () => {
      await saveWith({ week_completed_now: true, current_streak_weeks: 2 });
      expect(rows()).toEqual(['Settimana completata! 🔥', 'Streak: 2 settimane']);
      cleanup(); localStorage.clear();
      await saveWith({ streak_milestone: true, current_streak_weeks: 1 });
      expect(rows()).toEqual(['Settimana completata! 🔥', 'Streak: 1 settimana']);
    });

    it('streak senza festa: solo la riga «Streak: 1 settimana» (singolare)', async () => {
      await saveWith({ current_streak_weeks: 1 });
      expect(rows()).toEqual(['Streak: 1 settimana']);
    });

    it('nessuna streak: la riga non c\'è', async () => {
      await saveWith({ current_streak_weeks: 0, level: 3 });
      expect(rows()).toEqual(['Livello 3']);
    });

    it('livello nuovo: «Livello 4 raggiunto! 🎉» con i punti sulla stessa riga', async () => {
      await saveWith({ leveled_up: true, new_level: 4, level: 4, xp_gained: 80 });
      expect(rows()).toEqual(['Livello 4 raggiunto! 🎉 · +80 punti']);
    });

    it('livello senza salto con punti; «+1 punto» al singolare; senza punti niente « · »', async () => {
      await saveWith({ level: 12, xp_gained: 80 });
      expect(rows()).toEqual(['Livello 12 · +80 punti']);
      cleanup(); localStorage.clear();
      await saveWith({ level: 12, xp_gained: 1 });
      expect(rows()).toEqual(['Livello 12 · +1 punto']);
      cleanup(); localStorage.clear();
      await saveWith({ level: 12, xp_gained: 0 });
      expect(rows()).toEqual(['Livello 12']);
    });

    it('punti presi senza livello nella risposta: nessuna riga di livello', async () => {
      await saveWith({ xp_gained: 80, current_streak_weeks: 2 });
      expect(rows()).toEqual(['Streak: 2 settimane']);
    });

    it('punti di sessione non assegnati: il motivo, in grigio', async () => {
      await saveWith({ level: 3, xp_session_awarded: false, xp_session_reason: 'too_short' });
      expect(rows()).toEqual(['Livello 3', 'Nessun XP di sessione: l\'allenamento deve durare almeno 20 minuti.']);
      expect(getComputedStyle(screen.getByText(/^Nessun XP di sessione/)).color).toBe(GREY);
    });

    it('uno e due traguardi nuovi', async () => {
      await saveWith({ unlocked_achievements: [{ key: 'primo', label: 'Primo allenamento' }] });
      expect(rows()).toEqual(['Nuovo traguardo: Primo allenamento']);
      cleanup(); localStorage.clear();
      await saveWith({ unlocked_achievements: [{ key: 'primo', label: 'Primo allenamento' }, { key: 'secondo', label: 'Secondo' }] });
      expect(rows()).toEqual(['Nuovi traguardi: Primo allenamento, Secondo']);
    });

    it('in inglese', async () => {
      await saveWith({ new_longest: true, current_streak_weeks: 2, leveled_up: true, new_level: 5, level: 5, xp_gained: 1, unlocked_achievements: [{ key: 'primo', label: 'Primo' }] });
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(screen.getByRole('heading', { level: 2, name: 'Streak, level and achievements' })).toBeTruthy();
      expect(rows()).toEqual(['New record! 🏆 2 weeks in a row', 'Level 5 reached! 🎉 · +1 point', 'New achievement: Primo']);
    });

    it('nessuna riga: niente riquadro', async () => {
      await saveWith({});
      expect(box()).toBeNull();
    });

    it('«già salvato» senza dati: niente riquadro vuoto', async () => {
      await saveWith({ already_saved: true });
      expect(box()).toBeNull();
      expect(screen.getByText('Allenamento già salvato')).toBeTruthy();
    });

    it('«già salvato» con la sola streak: una riga, quella della streak', async () => {
      await saveWith({ already_saved: true, current_streak_weeks: 4 });
      expect(rows()).toEqual(['Streak: 4 settimane']);
      expect(screen.getByText('Allenamento già salvato')).toBeTruthy();
    });

    it('modulo Livelli spento: niente riquadro e niente annuncio, il salvataggio riesce', async () => {
      noLevels();
      await saveWith({ new_longest: true, current_streak_weeks: 3, leveled_up: true, new_level: 4, level: 4, xp_gained: 80, unlocked_achievements: [{ key: 'primo', label: 'Primo' }], xp_session_awarded: false, xp_session_reason: 'too_short' });
      expect(box()).toBeNull();
      expect(status()).toBe('');
      expect(saveBody()).not.toBeNull();
      expect(screen.getByRole('button', { name: 'Fine' })).toBeTruthy();
    });

    it('nessun avviso a scomparsa con livello o traguardi: li dice la regione di stato, una volta e senza riscriverli', async () => {
      await saveWith({ leveled_up: true, new_level: 4, level: 4, unlocked_achievements: [{ key: 'primo', label: 'Primo' }] });
      const text = 'Livello 4 raggiunto! 🎉 · Nuovo traguardo: Primo';
      expect(screen.queryByRole('alert')).toBeNull();
      expect(status()).toBe(text);
      expect(screen.getAllByText(/Livello 4 raggiunto/)).toHaveLength(2);

      // Un nuovo render (si apre la card, passa il tempo) non tocca la regione: il lettore di schermo non lo riannuncia
      const changes = [];
      const observer = new MutationObserver((records) => changes.push(...records));
      observer.observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
      click('Condividi');
      await advance(5);
      observer.disconnect();
      expect(changes).toEqual([]);
      expect(status()).toBe(text);
    });

    it('niente annuncio per la sola streak', async () => {
      await saveWith({ new_longest: true, current_streak_weeks: 3 });
      expect(status()).toBe('');
    });
  });

  describe('tema scuro', () => {
    // Valori del tema scuro: carta #141416, testo bianco, testo secondario #a0a0a2, arancio #f59e0b, filetto bianco all'8%
    const PAPER = 'rgb(20, 20, 22)';
    const WHITE = 'rgb(255, 255, 255)';
    const GREY_DARK = 'rgb(160, 160, 162)';
    const ORANGE = 'rgb(245, 158, 11)';
    const LINE = 'rgba(255, 255, 255, 0.08)';
    const css = (el) => getComputedStyle(el);

    it('«Record di oggi»: carta, titolo, nome, testo, trofeo e filetto sono i colori del tema scuro', async () => {
      localStorage.setItem('themeMode', 'dark');
      lastTime([{ weight: 60, reps: '8' }]);
      await goSummary([[80, '8']]);
      const [li] = within(recordsBox()).getAllByRole('listitem');
      const [name, what] = li.lastElementChild.children;
      expect(css(recordsBox()).backgroundColor).toBe(PAPER);
      expect(css(screen.getByRole('heading', { level: 2, name: 'Record di oggi' })).color).toBe(GREY_DARK);
      expect(css(name).color).toBe(WHITE);
      expect(css(what).color).toBe(GREY_DARK);
      expect(css(li.querySelector('[data-testid="EmojiEventsIcon"]')).color).toBe(ORANGE);
      expect(css(li).borderTopColor).toBe(LINE);
    });

    it('riquadro «Streak, livello e traguardi»: carta, titolo, festa con la fiamma, righe e motivo in grigio', async () => {
      localStorage.setItem('themeMode', 'dark');
      responses['record_workout.php'] = () => json({ success: true, id: 77, new_longest: true, current_streak_weeks: 3, level: 4, xp_gained: 80, xp_session_awarded: false, xp_session_reason: 'too_short' });
      await goSummary([[80, '8']]);
      await saveNow();
      const box = screen.getByRole('heading', { level: 2, name: 'Streak, livello e traguardi' }).closest('.MuiPaper-root');
      const rows = within(box).getAllByRole('listitem');
      expect(css(box).backgroundColor).toBe(PAPER);
      expect(css(screen.getByRole('heading', { level: 2, name: 'Streak, livello e traguardi' })).color).toBe(GREY_DARK);
      expect(css(within(box).getByText('Nuovo record! 🏆 3 settimane consecutive')).color).toBe(WHITE);
      expect(css(rows[0].querySelector('[data-testid="LocalFireDepartmentIcon"]')).color).toBe(ORANGE);
      expect(css(within(box).getByText('Livello 4 · +80 punti')).color).toBe(WHITE);
      expect(css(within(box).getByText(/^Nessun XP di sessione/)).color).toBe(GREY_DARK);
      expect(css(rows[1]).borderTopColor).toBe(LINE);
    });
  });

  describe('pulsanti', () => {
    // Account Pro: può cambiare e aggiungere esercizi durante l'allenamento
    const proUser = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'pro', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: true, features: ['focus_session_edit'] });
    it('dopo il salvataggio: «Condividi» e «Fine», niente «Vai allo storico», «Torna alla home» né «Riepilogo sessione»', async () => {
      await goSummary([[80, '8']]);
      expect(screen.queryByRole('button', { name: 'Condividi' })).toBeNull();
      await saveNow();
      expect(screen.getByRole('button', { name: 'Condividi' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Vai allo storico' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Torna alla home' })).toBeNull();
      expect(screen.queryByText('Riepilogo sessione')).toBeNull();
      const share = screen.getByRole('button', { name: 'Condividi' });
      const done = screen.getByRole('button', { name: 'Fine' });
      expect(parseInt(getComputedStyle(share).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(getComputedStyle(done).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(share.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('«Condividi» apre la card con gli stessi dati e conta l\'apertura', async () => {
      await goSummary([[80, '8']]);
      await saveNow();
      expect(screen.queryByTestId('share-card')).toBeNull();
      click('Condividi');
      expect(screen.getByTestId('share-card').textContent).toBe('2026-10-20 17:40');
      expect(mockTrack).toHaveBeenCalledWith('workout_card', { action: 'open', from: 'summary' });
    });

    it('la freccia «Esci dall\'allenamento» ha una zona di tocco di 44 px, prima e dopo il salvataggio', async () => {
      await goSummary([[80, '8']]);
      const back = () => screen.getByRole('button', { name: 'Esci dall\'allenamento' });
      expect([getComputedStyle(back()).width, getComputedStyle(back()).height]).toEqual(['44px', '44px']);
      await saveNow();
      expect([getComputedStyle(back()).width, getComputedStyle(back()).height]).toEqual(['44px', '44px']);
    });

    it('«Condividi» passa alla card titolo, record e settimane di streak: sono quelli a schermo', async () => {
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [
        { exercise_id: 3, name: 'Panca piana', sets: [{ weight: 60, reps: '8' }] },
        { exercise_id: 4, name: 'Croci', sets: [{ weight: 0, reps: '10' }] },
      ] }] });
      responses['record_workout.php'] = () => json({ success: true, id: 77, new_longest: true, current_streak_weeks: 3 });
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ...savedDraft, selectedDay: fullDay, selectedDayId: 2, phase: 'summary',
        completedSets: {
          9: [{ setNumber: 1, weight: 70, reps: '8', intensity_technique: '', is_warmup: false }],
          10: [{ setNumber: 1, weight: 0, reps: '15', intensity_technique: '', is_warmup: false }],
        },
      }));
      await mount();
      click('Riprendi allenamento');
      await saveNow();
      const onScreen = within(recordsBox()).getAllByRole('listitem').map((li) => {
        const [name, what] = recordParts(li);
        return `${name}|${RECORD_TYPE_BY_TEXT[what.split(':')[0]]}`;
      });
      expect(onScreen).toEqual(['Panca piana|weight', 'Croci|reps']);
      const streakOnScreen = Number(/\d+/.exec(within(screen.getByRole('heading', { name: 'Streak, livello e traguardi' }).closest('.MuiPaper-root')).getAllByRole('listitem')[0].textContent)[0]);

      click('Condividi');
      expect(screen.getByTestId('share-title').textContent).toBe('Push Pull · Push completo');
      expect(within(screen.getByTestId('share-records')).getAllByRole('listitem').map((li) => li.textContent).sort()).toEqual([...onScreen].sort());
      expect(screen.getByTestId('share-streak').textContent).toBe(String(streakOnScreen));
    });

    it('«Fine» porta alla Home', async () => {
      await goSummary([[80, '8']]);
      await saveNow();
      click('Fine');
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('prima del salvataggio non c\'è «Aggiungi esercizio», nemmeno con la funzione Plus', async () => {
      responses['user/read.php'] = proUser;
      await goSummary([[80, '8']]);
      expect(screen.queryByRole('button', { name: /^Aggiungi esercizio/ })).toBeNull();
      expect(screen.getByRole('button', { name: 'Salva allenamento' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Annulla' })).toBeTruthy();
    });

    it('il picker in aggiunta, aperto dal «⋯», accetta "8" e "8-10" e rifiuta Ripetizioni o Serie non valide', async () => {
      responses['user/read.php'] = proUser;
      await startDay('Push');
      await chooseAction('Aggiungi esercizio');
      fireEvent.click(screen.getByText('Croci ai cavi'));
      const dialog = within(screen.getByRole('dialog'));
      const addButton = () => dialog.getByRole('button', { name: 'Aggiungi' });
      const setField = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });

      // Parte dalla forma dell'esercizio corrente (Panca: 2 × 8-10)
      expect(dialog.getByLabelText('Serie').value).toBe('2');
      expect(dialog.getByLabelText('Ripetizioni').value).toBe('8-10');
      expect(addButton().disabled).toBe(false);

      ['abc', '', '10-8', '8-10-12', '0'].forEach((reps) => {
        setField('Ripetizioni', reps);
        expect(addButton().disabled, `Ripetizioni "${reps}"`).toBe(true);
      });
      setField('Ripetizioni', '8-10');
      expect(addButton().disabled).toBe(false);
      ['0', '', '99'].forEach((sets) => {
        setField('Serie', sets);
        expect(addButton().disabled, `Serie "${sets}"`).toBe(true);
      });
      setField('Serie', '2');
      expect(addButton().disabled).toBe(false);
    });

    it('l\'esercizio aggiunto dal «⋯» ha l\'obiettivo scritto nel picker su ogni serie', async () => {
      responses['user/read.php'] = proUser;
      await startDay('Push');
      await chooseAction('Aggiungi esercizio');
      fireEvent.click(screen.getByText('Croci ai cavi'));
      const dialog = within(screen.getByRole('dialog'));
      fireEvent.change(dialog.getByLabelText('Ripetizioni'), { target: { value: '6-8' } });
      fireEvent.change(dialog.getByLabelText('Serie'), { target: { value: '3' } });
      click('Aggiungi');
      await advance(0.5);
      // Messo subito dopo la Panca: finite le sue due serie si arriva all'esercizio aggiunto
      doSet();
      click('Salta timer');
      doSet();
      await advance(0.5);

      expect(screen.getByRole('heading', { name: 'Croci ai cavi' })).toBeTruthy();
      expect(screen.getByText('Serie 1 di 3')).toBeTruthy();
      expect(screen.getByLabelText('Ripetizioni').getAttribute('placeholder')).toBe('6-8');
    });

    it('nel «⋯» della serie «Aggiungi esercizio» c\'è ancora', async () => {
      responses['user/read.php'] = proUser;
      await startDay('Push');
      openMenu();
      expect(menuItem('Aggiungi esercizio')).toBeTruthy();
    });
  });
});

describe('correggere una serie dal recupero e dal menu «⋯» (#230)', () => {
  const squat = {
    id: 11, exercise_id: 5, exercise_name: 'Squat', rest: 60, muscle_group: 'gambe', equipment: 'bilanciere',
    planned_sets: plannedSets(1, times(3, { min: 5, max: 5 })),
  };
  const press = (rows, equipment = 'bilanciere') => ({
    id: 12, exercise_id: 6, exercise_name: 'Pressa', rest: 60, muscle_group: 'gambe', equipment, planned_sets: plannedSets(0, rows),
  });
  const withDay = (day) => { responses['read_plans.php'] = () => json({ records: [{ id: 6, name: day.name, is_active: true, days: [day] }] }); };
  const pressDay = (exercise) => ({ id: 4, name: 'Pressa', exercises: [exercise] });
  const lastTimePress = (sets) => { responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 6, name: 'Pressa', sets }] }] }); };
  const flat = (text) => text.replace(/\s/g, ' ');
  // La riga del recupero è un bottone solo, riconosciuto dal nome «Correggi {esercizio}, {serie}: {valori}»
  const restRow = (exercise) => screen.getByRole('button', { name: new RegExp(`^Correggi ${exercise}, `) });
  const doneDialog = () => screen.getByRole('dialog', { name: 'Serie fatte' });
  const inDialog = () => within(doneDialog());
  const nextLine = () => flat(screen.getByTestId('rest-next-set').textContent);
  const weightField = () => screen.getByLabelText('Peso (kg)');
  // Il tempo delle transizioni della finestra, in millisecondi: `advance` conta secondi e farebbe finire il recupero
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(500); });
  const openRestRow = async (exercise = 'Panca piana') => { fireEvent.click(restRow(exercise)); await settle(); };
  const saveCorrection = async () => { fireEvent.click(inDialog().getByRole('button', { name: 'Salva' })); await advance(0); };
  const closeDialog = async () => { fireEvent.click(inDialog().getByRole('button', { name: 'Chiudi' })); await settle(); };

  describe('nel recupero', () => {
    it('sotto il nome dell\'esercizio e sopra «prossima serie»: «Serie 1 · 32 kg × 9 · Correggi», un bottone da 44 px', async () => {
      await startDay('Push');
      doSet('32', '9');
      const row = restRow('Panca piana');
      expect(flat(row.textContent)).toBe('Serie 1 · 32 kg × 9 · Correggi');
      expect(parseInt(getComputedStyle(row).minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(row.getAttribute('aria-haspopup')).toBe('dialog');
      const name = screen.getByText('Panca piana');
      const next = screen.getByText('Prossima: Serie 2 di 2');
      expect(name.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(row.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('il nome accessibile è quello dei chip del riepilogo: «Correggi {esercizio}, {serie}: {valori}»', async () => {
      await startDay('Push');
      doSet('32', '9');
      expect(flat(restRow('Panca piana').getAttribute('aria-label'))).toBe('Correggi Panca piana, Serie 1: 32 kg × 9');
    });

    it('sobrio: etichetta e valore nel colore secondario, «Correggi» nel colore del testo e più pesante, senza icona', async () => {
      await startDay('Push');
      doSet('32', '9');
      const row = restRow('Panca piana');
      const action = within(row).getByText('Correggi');
      const value = within(row).getByText(/32.kg × 9/);
      // Secondario come il nome dell'esercizio, colore del testo come la riga «prossima»
      expect(getComputedStyle(value).color).toBe(getComputedStyle(screen.getByText('Panca piana')).color);
      expect(getComputedStyle(action).color).toBe(getComputedStyle(screen.getByTestId('rest-next-set')).color);
      expect(getComputedStyle(action).color).not.toBe(getComputedStyle(value).color);
      expect(Number(getComputedStyle(action).fontWeight)).toBeGreaterThanOrEqual(600);
      expect(getComputedStyle(value).fontVariantNumeric).toBe('tabular-nums');
      expect(row.querySelector('svg')).toBeNull();
    });

    it('in libbre il valore è in lb', async () => {
      account.weightUnit = 'lb';
      await startDay('Push');
      doSetLb('220', '8');
      expect(flat(restRow('Panca piana').textContent)).toBe('Serie 1 · 220 lb × 8 · Correggi');
    });

    it('un riscaldamento ha il nome che ha altrove: «Riscaldamento 1»', async () => {
      withDay({ id: 3, name: 'Gambe', exercises: [squat] });
      await startDay('Gambe');
      doSet('20', '10');
      expect(flat(restRow('Squat').textContent)).toBe('Riscaldamento 1 · 20 kg × 10 · Correggi');
      expect(flat(restRow('Squat').getAttribute('aria-label'))).toBe('Correggi Squat, Riscaldamento 1: 20 kg × 10');
    });

    it('con una tecnica la riga la scrive come i chip del riepilogo, prima di «Correggi»', async () => {
      withDay(pressDay(press([{ min: 5, max: 5 }, { min: 5, max: 5 }])));
      await startDay('Pressa');
      fireEvent.click(screen.getByRole('button', { name: 'Rest pause' }));
      doSet('60', '5');
      expect(flat(restRow('Pressa').textContent)).toBe('Serie 1 · 60 kg × 5 · Rest pause · Correggi');
      expect(flat(restRow('Pressa').getAttribute('aria-label'))).toBe('Correggi Pressa, Serie 1: 60 kg × 5, Rest pause');
    });

    it('in inglese: «Set 1 · 32 kg × 9 · Correct»', async () => {
      await startDay('Push');
      doSet('32', '9');
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(flat(screen.getByRole('button', { name: /^Correct Panca piana, / }).textContent)).toBe('Set 1 · 32 kg × 9 · Correct');
    });

    it('il tocco apre «Serie fatte» con quella serie già in modifica, e il recupero continua a scorrere', async () => {
      await startDay('Push');
      doSet('32', '9');
      fireEvent.click(restRow('Panca piana'));
      await settle();
      expect(inDialog().getByRole('group', { name: 'Correggi Serie 1' })).toBeTruthy();
      expect(inDialog().getByLabelText('Peso (kg)').value).toBe('32');
      expect(inDialog().getByLabelText('Ripetizioni').value).toBe('9');
      expect(screen.getByText('01:30')).toBeTruthy();
      await advance(10);
      expect(screen.getByText('01:20')).toBeTruthy();
    });

    it('corretta: la riga mostra il valore nuovo, la bozza anche, e chiusa la finestra il fuoco torna alla riga', async () => {
      await startDay('Push');
      doSet('32', '9');
      await openRestRow();
      fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '34' } });
      await saveCorrection();
      expect(inDialog().getAllByRole('status').map((el) => el.textContent)).toContain('Serie corretta.');
      await closeDialog();
      expect(flat(restRow('Panca piana').textContent)).toBe('Serie 1 · 34 kg × 9 · Correggi');
      expect(draft().completedSets[9][0].weight).toBe(34);
      expect(document.activeElement).toBe(restRow('Panca piana'));
    });

    it('«Chiudi» senza correggere: niente cambia e il fuoco torna alla riga', async () => {
      await startDay('Push');
      doSet('32', '9');
      await openRestRow();
      await closeDialog();
      expect(flat(restRow('Panca piana').textContent)).toBe('Serie 1 · 32 kg × 9 · Correggi');
      expect(document.activeElement).toBe(restRow('Panca piana'));
    });

    describe('la serie dopo si ricalcola come se la serie fosse stata segnata giusta', () => {
      const rows = [{ min: 8, max: 8 }, { min: 8, max: 8 }];

      it('con un suggerimento (stesso blocco): peso nel campo e riga «prossima» seguono il valore corretto', async () => {
        account.user = { focus_tools: { plates: false } };
        withDay(pressDay(press(rows)));
        lastTimePress([{ weight: 60, reps: '8' }, { weight: 60, reps: '7' }]);
        await startDay('Pressa');
        doSet('60', '8');
        expect(nextLine()).toBe('60 kg × 8');
        await openRestRow('Pressa');
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '62.5' } });
        await saveCorrection();
        await closeDialog();
        expect(nextLine()).toBe('62,5 kg × 8');
        click('Salta timer');
        expect(weightField().value).toBe('62.5');
        // Il campo è a 62,5, il suggerimento «resta a 60» è quello di prima della correzione
        expect(screen.getByRole('group', { name: 'Peso suggerito' }).textContent).toBe('Suggerito 60\u00a0kg · Usa · Perché?');
      });

      it('senza suggerimento, corpo libero con zavorra: la serie dopo riparte dal peso corretto', async () => {
        withDay(pressDay(press(rows, 'corpo_libero')));
        await startDay('Pressa');
        doSet('5', '8');
        expect(nextLine()).toBe('5 kg × 8');
        await openRestRow('Pressa');
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '7.5' } });
        await saveCorrection();
        await closeDialog();
        expect(nextLine()).toBe('7,5 kg × 8');
        click('Salta timer');
        expect(weightField().value).toBe('7.5');
      });

      it('senza suggerimento, attrezzo con campo vuoto: il campo resta vuoto e la riga «prossima» segue il peso corretto', async () => {
        await startDay('Push');
        doSet('60', '8');
        expect(nextLine()).toBe('60 kg × 8-10');
        await openRestRow();
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '62.5' } });
        await saveCorrection();
        await closeDialog();
        expect(nextLine()).toBe('62,5 kg × 8-10');
        click('Salta timer');
        expect(weightField().value).toBe('');
      });

      it('in libbre: il peso corretto arriva alla serie dopo in kg giusti', async () => {
        account.weightUnit = 'lb';
        withDay(pressDay(press(rows, 'corpo_libero')));
        await startDay('Pressa');
        doSetLb('10', '8');
        await openRestRow('Pressa');
        fireEvent.change(inDialog().getByLabelText('Peso (lb)'), { target: { value: '15' } });
        await saveCorrection();
        await closeDialog();
        click('Salta timer');
        expect(screen.getByLabelText('Peso (lb)').value).toBe('15');
      });
    });

    const rows3 = [{ min: 8, max: 8 }, { min: 8, max: 8 }, { min: 8, max: 8 }];

    describe('ricalcolo: ripetizioni sole e altra serie dell\'elenco', () => {
      it('corrette le sole ripetizioni: il peso preparato e la riga «prossima» restano quelli di prima', async () => {
        withDay(pressDay(press(rows3, 'corpo_libero')));
        await startDay('Pressa');
        doSet('5', '8');
        expect(nextLine()).toBe('5 kg × 8');
        await openRestRow('Pressa');
        fireEvent.change(inDialog().getByLabelText('Ripetizioni'), { target: { value: '10' } });
        await saveCorrection();
        await closeDialog();
        expect(flat(restRow('Pressa').textContent)).toBe('Serie 1 · 5 kg × 10 · Correggi');
        expect(nextLine()).toBe('5 kg × 8');
        click('Salta timer');
        expect(weightField().value).toBe('5');
      });

      it('corretta una serie diversa da quella appena fatta: la proposta parte ancora dall\'ultima serie fatta, non da quella corretta', async () => {
        withDay(pressDay(press(rows3, 'corpo_libero')));
        await startDay('Pressa');
        doSet('5', '8');
        click('Salta timer');
        doSet('6', '8');
        expect(restRow('Pressa').textContent).toMatch(/^Serie 2/);
        await openRestRow('Pressa');
        fireEvent.click(inDialog().getByRole('button', { name: 'Annulla' }));
        await settle();
        fireEvent.click(inDialog().getByRole('button', { name: /^Serie 1/ }));
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '9' } });
        await saveCorrection();
        await closeDialog();
        expect(nextLine()).toBe('6 kg × 8');
        click('Salta timer');
        expect(weightField().value).toBe('6');
        expect(draft().completedSets[12][0].weight).toBe(9);
      });
    });

    describe('ricalcolo sull\'elenco corretto, con serie dello stesso blocco non vicine', () => {
      it('corretta la serie 1 dal recupero dopo la 2, la serie 3 (stesso blocco) riparte dal peso corretto', async () => {
        withDay(pressDay(press(rows3)));
        lastTimePress([{ weight: 60, reps: '8' }, { weight: 70, reps: '8' }, { weight: 60, reps: '8' }]);
        await startDay('Pressa');
        doSet('60', '8');
        click('Salta timer');
        // L'ultima volta la serie 2 (70 × 8) ha raggiunto l'obiettivo: oggi propone di salire a 72,5; si fa 70
        expect(weightField().value).toBe('72.5');
        doSet('70', '8');
        expect(nextLine()).toBe('60 kg × 8');
        await openRestRow('Pressa');
        fireEvent.click(inDialog().getByRole('button', { name: 'Annulla' }));
        await settle();
        fireEvent.click(inDialog().getByRole('button', { name: /^Serie 1/ }));
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '65' } });
        await saveCorrection();
        await closeDialog();
        expect(nextLine()).toBe('65 kg × 8');
        click('Salta timer');
        expect(weightField().value).toBe('65');
      });
    });

    describe('il recupero che finisce', () => {
      it('con la finestra aperta e un valore scritto: la finestra resta e il valore non si perde, poi si salva', async () => {
        await startDay('Push');
        doSet('32', '9');
        await openRestRow();
        fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '34' } });
        await advance(95);
        expect(screen.getByText('00:00')).toBeTruthy();
        expect(doneDialog()).toBeTruthy();
        expect(inDialog().getByLabelText('Peso (kg)').value).toBe('34');
        await saveCorrection();
        await closeDialog();
        expect(screen.getByText('00:00')).toBeTruthy();
        expect(flat(restRow('Panca piana').textContent)).toBe('Serie 1 · 34 kg × 9 · Correggi');
        expect(document.activeElement).toBe(restRow('Panca piana'));
      });

      it('la riga si può usare anche a tempo scaduto', async () => {
        await startDay('Push');
        doSet('32', '9');
        await advance(95);
        await openRestRow();
        expect(inDialog().getByRole('group', { name: 'Correggi Serie 1' })).toBeTruthy();
      });

      describe('annuncio «Recupero finito» dentro la finestra (la pagina dietro è nascosta ai lettori di schermo)', () => {
        const REST_OVER = 'Recupero finito: puoi fare la serie successiva';
        const statuses = () => inDialog().getAllByRole('status');

        it('una regione role="status" già montata e vuota prima della scadenza, piena a 00:00', async () => {
          await startDay('Push');
          doSet('32', '9');
          await openRestRow();
          const before = statuses();
          expect(before.map((el) => el.textContent)).not.toContain(REST_OVER);
          await advance(95);
          const announced = statuses().filter((el) => el.textContent === REST_OVER);
          expect(announced).toHaveLength(1);
          expect(before).toContain(announced[0]);
        });

        it('l\'annuncio non nasconde il testo né sposta la finestra: è nascosto alla vista', async () => {
          await startDay('Push');
          doSet('32', '9');
          await openRestRow();
          await advance(95);
          const region = statuses().find((el) => el.textContent === REST_OVER);
          expect(getComputedStyle(region).position).toBe('absolute');
          expect(getComputedStyle(region).width).toBe('1px');
        });

        it('aperta dai pallini o dal menu «⋯» la finestra non annuncia il recupero, nemmeno a recupero già scaduto', async () => {
          await startDay('Push');
          doSet('32', '9');
          await advance(95);
          click('Salta timer');
          fireEvent.click(screen.getByRole('button', { name: /^Serie fatte/ }));
          await settle();
          expect(doneDialog().textContent).not.toContain('Recupero finito');
          await closeDialog();
          openMenu();
          fireEvent.click(screen.getByRole('menuitem', { name: 'Correggi una serie' }));
          await settle();
          expect(doneDialog().textContent).not.toContain('Recupero finito');
        });
      });

      it('«Salta timer» e ±15 s funzionano come prima, con la riga presente', async () => {
        await startDay('Push');
        doSet('32', '9');
        click('15 secondi in più');
        expect(screen.getByText('01:45')).toBeTruthy();
        click('15 secondi in meno');
        expect(screen.getByText('01:30')).toBeTruthy();
        click('Salta timer');
        expect(screen.queryByText('Recupero')).toBeNull();
        expect(screen.queryByRole('button', { name: /^Correggi Panca piana, / })).toBeNull();
        expect(screen.getByText('Serie 2 di 2')).toBeTruthy();
      });
    });
  });

  describe('menu «⋯»', () => {
    const correctItem = () => screen.queryByRole('menuitem', { name: 'Correggi una serie' });

    it('senza serie fatte la voce non c\'è', async () => {
      withDay({ id: 3, name: 'Gambe', exercises: [squat] });
      await startDay('Gambe');
      openMenu();
      expect(correctItem()).toBeNull();
    });

    it('con una serie fatta c\'è: dopo «Salta…» e prima di «Cambia» e «Aggiungi», con la matita e 44 px', async () => {
      withDay({ id: 3, name: 'Gambe', exercises: [squat] });
      await startDay('Gambe');
      await chooseAction('Salta riscaldamento');
      doSet();
      click('Salta timer');
      openMenu();
      expect(screen.getAllByRole('menuitem').map((el) => el.getAttribute('aria-label') ?? el.textContent))
        .toEqual(['Salta serie', 'Salta esercizio', 'Correggi una serie', 'Dischi', 'Cambia esercizio (Plus)', 'Aggiungi esercizio (Plus)']);
      expect(correctItem().querySelector('[data-testid="EditOutlinedIcon"]')).toBeTruthy();
      expect(parseInt(getComputedStyle(correctItem()).minHeight, 10)).toBeGreaterThanOrEqual(44);
    });

    it('apre «Serie fatte» come i pallini (elenco, nessuna serie in modifica) a menu chiuso, e chiusa riporta il fuoco su «⋯»', async () => {
      await startDay('Push');
      doSet('32', '9');
      click('Salta timer');
      openMenu();
      fireEvent.click(correctItem());
      await settle();
      expect(screen.queryByRole('menu')).toBeNull();
      expect(doneDialog()).toBeTruthy();
      expect(inDialog().queryByRole('group')).toBeNull();
      expect(inDialog().getByText('Tocca una serie per correggerla.')).toBeTruthy();
      await closeDialog();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
    });

    it('in inglese la voce è «Correct a set»', async () => {
      await startDay('Push');
      doSet('32', '9');
      click('Salta timer');
      await act(async () => { await i18n.changeLanguage('en'); });
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      expect(screen.getByRole('menuitem', { name: 'Correct a set' })).toBeTruthy();
    });
  });
  describe('il campo della serie in corso non si tocca dai pallini e dal menu', () => {
    const typedWeight = async () => {
      await startDay('Push');
      doSet('60', '8');
      click('Salta timer');
      fireEvent.change(weightField(), { target: { value: '77' } });
    };

    it('una correzione dai pallini lascia il peso scritto a mano', async () => {
      await typedWeight();
      fireEvent.click(screen.getByRole('button', { name: /^Serie fatte/ }));
      await settle();
      fireEvent.click(inDialog().getByRole('button', { name: /^Serie 1/ }));
      fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '62.5' } });
      await saveCorrection();
      expect(inDialog().getByRole('status').textContent).toBe('Serie corretta.');
      await closeDialog();
      expect(weightField().value).toBe('77');
      expect(draft().completedSets[9][0].weight).toBe(62.5);
    });

    it('una correzione dal menu «⋯» lascia il peso scritto a mano', async () => {
      await typedWeight();
      openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Correggi una serie' }));
      await settle();
      fireEvent.click(inDialog().getByRole('button', { name: /^Serie 1/ }));
      fireEvent.change(inDialog().getByLabelText('Peso (kg)'), { target: { value: '62.5' } });
      await saveCorrection();
      await closeDialog();
      expect(weightField().value).toBe('77');
      expect(draft().completedSets[9][0].weight).toBe(62.5);
    });
  });
});

describe('Dischi in Focus: strumento, voce del menu «⋯» e bilanciere dell\'esercizio (#149)', () => {
  const NBSP = ' ';
  const barbell = { ...bench, equipment: 'bilanciere' };
  const machine = { ...fly, equipment: 'macchina' };
  const withDay = (...exercises) => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises }] }] });
  };
  const weightField = () => screen.getByLabelText('Peso (kg)');
  const platesDialog = () => within(screen.getByRole('dialog', { name: 'Dischi' }));
  const openPlates = async () => { await chooseAction('Dischi'); };
  const closePlates = async () => { fireEvent.click(platesDialog().getByRole('button', { name: 'Chiudi' })); await advance(0.5); };
  const barSelect = () => platesDialog().getByRole('combobox', { name: 'Bilanciere' });
  const barText = () => barSelect().textContent.replaceAll(NBSP, ' ');
  const chooseBar = async (label) => {
    fireEvent.mouseDown(barSelect());
    fireEvent.click(screen.getByRole('option', { name: (name) => name.replaceAll(NBSP, ' ') === label }));
    await advance(0.5);
  };
  const saveCalls = () => fetchMock.mock.calls.filter(([url]) => url.includes('record_workout.php')).map(([, init]) => JSON.parse(init.body));
  const save = async () => { await act(async () => { click('Salva allenamento'); }); await advance(0); };
  const hasMenuItem = (name) => {
    openMenu();
    const found = screen.queryByRole('menuitem', { name }) !== null;
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    return found;
  };

  describe('la voce «Dischi» del menu', () => {
    it.each([['bilanciere'], ['multipower'], ['macchina'], [undefined]])('esercizio con attrezzo «%s»: la voce c\'è, dopo «Salta esercizio» e prima di «Cambia esercizio»', async (equipment) => {
      withDay({ ...bench, equipment });
      await startDay('Push');
      openMenu();
      expect(screen.getAllByRole('menuitem').map((item) => item.textContent.replace(/Plus$/, ''))).toEqual(['Salta esercizio', 'Dischi', 'Cambia esercizio', 'Aggiungi esercizio']);
    });

    it.each([['manubri'], ['cavi'], ['corpo_libero'], ['kettlebell']])('esercizio con attrezzo «%s»: la voce non c\'è', async (equipment) => {
      withDay({ ...bench, equipment });
      await startDay('Push');
      expect(hasMenuItem('Dischi')).toBe(false);
    });

    it('con lo strumento «Dischi» spento la voce non c\'è', async () => {
      account.user = { focus_tools: { plates: false } };
      withDay(barbell);
      await startDay('Push');
      expect(hasMenuItem('Dischi')).toBe(false);
    });

    it('accende e spegne con l\'account: solo plates false la toglie', async () => {
      account.user = { focus_tools: { technique: false, suggested_weight: false } };
      withDay(barbell);
      await startDay('Push');
      expect(hasMenuItem('Dischi')).toBe(true);
    });

    it('si apre a menu chiuso, con il peso scritto nel campo, e alla chiusura il fuoco torna su «⋯»', async () => {
      withDay(barbell);
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      await openPlates();
      expect(screen.queryByRole('menu')).toBeNull();
      expect(platesDialog().getByText('100 kg')).toBeTruthy();
      expect(platesDialog().getByRole('group', { name: 'Per lato: 2 da 20 kg' })).toBeTruthy();
      await closePlates();
      expect(screen.queryByRole('dialog', { name: 'Dischi' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
    });

    it('il peso in libbre è quello del campo, con i dischi in libbre', async () => {
      account.weightUnit = 'lb';
      withDay(barbell);
      await startDay('Push');
      fireEvent.change(screen.getByLabelText('Peso (lb)'), { target: { value: '225' } });
      await openPlates();
      expect(platesDialog().getByText('225 lb')).toBeTruthy();
      expect(platesDialog().getByRole('group', { name: 'Per lato: 2 da 45 lb' })).toBeTruthy();
    });

    it('macchina: parte da «Senza bilanciere»; il campo vuoto mostra l\'invito a scrivere un peso', async () => {
      withDay(machine);
      await startDay('Push');
      await openPlates();
      expect(barText()).toBe('Senza bilanciere');
      expect(platesDialog().getAllByText('Scrivi un peso per vedere i dischi.')).toHaveLength(2);
    });
  });

  describe('la riga dei dischi (#149): sotto i campi e nel recupero', () => {
    const topBackoff = { ...barbell, planned_sets: plannedSets(0, [{ min: 5, max: 5 }, { min: 8, max: 8 }]) };
    const topBackoffHistory = () => {
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 100, reps: '5' }, { weight: 85, reps: '8' }] }] }] });
    };
    const plain = (node) => node.textContent.replaceAll(NBSP, ' ');

    it('bilanciere con un peso nel campo: la riga dei dischi sta al posto di quella del peso suggerito, con la differenza', async () => {
      withDay(topBackoff);
      topBackoffHistory();
      await startDay('Push');
      expect(weightField().value).toBe('102.5');
      // Il suggerito della prima serie (102,5) e quello del back-off (87,5) hanno il carico pensato: 20 · 10 · 10 · 1,25, da cui si arriva
      // a 20 · 10 · 2,5 · 1,25 togliendo un 10 e aggiungendo 2,5 invece di sfilare un 20 (prima di #149 PR 2: 20 · 20 · 1,25)
      expect(plain(screen.getByTestId('plates-line'))).toBe('Per lato 20 · 10 · 10 · 1,25 · ↑ +2,5 kg');
      expect(screen.queryByRole('group', { name: 'Peso suggerito' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^(Perché|Why)\?/ })).toBeNull();
    });

    it('un peso scritto diverso dal suggerito: «Usa» lo riscrive nel campo e la riga torna a dire la differenza', async () => {
      withDay(topBackoff);
      topBackoffHistory();
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      expect(plain(screen.getByTestId('plates-line'))).toBe('Per lato 20 · 20 · Usa 102,5 kg');
      click(`Usa 102,5${NBSP}kg`);
      expect(weightField().value).toBe('102.5');
      // Il peso è di nuovo il previsto: il carico pensato (vedi il test sopra)
      expect(plain(screen.getByTestId('plates-line'))).toBe('Per lato 20 · 10 · 10 · 1,25 · ↑ +2,5 kg');
    });

    it('un tocco sulla riga apre «Dischi» con la spiegazione del suggerimento, e alla chiusura il fuoco torna sulla riga', async () => {
      withDay(topBackoff);
      topBackoffHistory();
      await startDay('Push');
      const row = within(screen.getByTestId('plates-line')).getAllByRole('button')[0];
      fireEvent.click(row);
      await advance(0.5);
      expect(platesDialog().getByRole('heading', { name: /^Perché 102,5/ })).toBeTruthy();
      await closePlates();
      expect(document.activeElement).toBe(row);
    });

    it('con lo strumento «Dischi» spento, o senza bilanciere, la riga dei dischi non c\'è e resta quella del peso suggerito', async () => {
      account.user = { focus_tools: { plates: false } };
      withDay(topBackoff);
      topBackoffHistory();
      await startDay('Push');
      expect(screen.queryByTestId('plates-line')).toBeNull();
      expect(screen.getByRole('group', { name: 'Peso suggerito' })).toBeTruthy();
      doSet('100', '5');
      expect(screen.queryByTestId('rest-plates')).toBeNull();
    });

    it('manubri con «Dischi» acceso, un peso scritto e un suggerimento: la riga del peso suggerito con «Perché?», nessuna riga dei dischi e nessuna voce «Dischi» in «⋯»', async () => {
      withDay({ ...bench, equipment: 'manubri', planned_sets: plannedSets(0, [{ min: 8, max: 8 }, { min: 8, max: 8 }]) });
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 20, reps: '8' }, { weight: 20, reps: '8' }] }] }] });
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '15' } });
      expect(screen.queryByTestId('plates-line')).toBeNull();
      expect(plain(screen.getByRole('group', { name: 'Peso suggerito' }))).toBe('Suggerito 22 kg · Usa · Perché?');
      expect(screen.getByRole('button', { name: /^Perché\?/ })).toBeTruthy();
      expect(hasMenuItem('Dischi')).toBe(false);
    });

    it('macchina senza bilanciere scelto: niente riga dei dischi né sotto i campi né nel recupero', async () => {
      withDay(machine);
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '40' } });
      expect(screen.queryByTestId('plates-line')).toBeNull();
      doSet('40', '12');
      expect(screen.queryByTestId('rest-plates')).toBeNull();
    });

    it('nel recupero: dopo il top set a 100 kg e prima del back-off a 87,5 dice cosa togliere e aggiungere', async () => {
      withDay(topBackoff);
      topBackoffHistory();
      await startDay('Push');
      doSet('100', '5');
      expect(plain(screen.getByTestId('rest-next-set'))).toBe('87,5 kg × 8');
      expect(plain(screen.getByTestId('rest-plates'))).toBe('Togli 20 · aggiungi 10 · 2,5 · 1,25 · diventa 20 · 10 · 2,5 · 1,25 per lato');
    });

    it('nel recupero, con lo stesso peso: «Stessi dischi»', async () => {
      withDay(barbell);
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      doSet('100', '8');
      expect(plain(screen.getByTestId('rest-plates'))).toBe('Stessi dischi');
    });
  });

  // Il carico pensato (#149, PR 2): suggerimenti 100, 90, 90 (ultima volta 100, 90, 90 a 4 ripetizioni su 5: restano) e il piano 20 · 15 · 5, 20 · 15, 20 · 15
  describe('il carico pensato: i dischi che fanno cambiare meno tra le serie', () => {
    const NOTE = 'Dischi scelti per cambiarne meno tra una serie e l\'altra.';
    const plain = (node) => node.textContent.replaceAll(NBSP, ' ');
    const stayDay = (warmups = 0) => ({ ...barbell, planned_sets: plannedSets(warmups, times(3, { min: 5, max: 5 })) });
    const stayHistory = () => {
      responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 100, reps: '4' }, { weight: 90, reps: '4' }, { weight: 90, reps: '4' }] }] }] });
    };
    const openFromLine = async () => {
      fireEvent.click(within(screen.getByTestId('plates-line')).getAllByRole('button')[0]);
      await advance(0.5);
    };

    it('la riga dice 20 · 15 · 5, il recupero dice di togliere il 5 e la serie dopo dice 20 · 15', async () => {
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      expect(weightField().value).toBe('100');
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 15 · 5')).toBe(true);
      doSet('100', '5');
      expect(plain(screen.getByTestId('rest-next-set'))).toBe('90 kg × 5');
      expect(plain(screen.getByTestId('rest-plates'))).toBe('Togli 5 · resta 20 · 15 per lato');
      click('Salta timer');
      expect(weightField().value).toBe('90');
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 15')).toBe(true);
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 15 · 5')).toBe(false);
    });

    it('la finestra «Dischi» ha i dischi del piano e la riga che spiega; con il carico dei dischi più grandi (la seconda serie) la riga non c\'è', async () => {
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      await openFromLine();
      expect(platesDialog().getByRole('group', { name: 'Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 5 kg' })).toBeTruthy();
      expect(platesDialog().getByText(NOTE)).toBeTruthy();
      await closePlates();
      doSet('100', '5');
      click('Salta timer');
      await openFromLine();
      expect(platesDialog().getByRole('group', { name: 'Per lato: 1 da 20 kg, 1 da 15 kg' })).toBeTruthy();
      expect(platesDialog().queryByText(NOTE)).toBeNull();
    });

    it('un peso scritto diverso dal previsto: i dischi più grandi e niente riga nella finestra', async () => {
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '95' } });
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 15 · 2,5')).toBe(true);
      await openFromLine();
      expect(platesDialog().queryByText(NOTE)).toBeNull();
    });

    it('il recupero dopo una serie fatta con un peso diverso dal previsto usa i dischi più grandi per quella serie: 95 → 90 toglie il 2,5', async () => {
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      doSet('95', '5');
      expect(plain(screen.getByTestId('rest-plates'))).toBe('Togli 2,5 · resta 20 · 15 per lato');
    });

    it('il riscaldamento usa i dischi più grandi anche se il suo peso è quello della prima serie allenante', async () => {
      withDay(stayDay(1));
      stayHistory();
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 20')).toBe(true);
      await openFromLine();
      expect(platesDialog().queryByText(NOTE)).toBeNull();
      await closePlates();
      doSet('100', '5');
      // Dall'ultimo riscaldamento (20 · 20) alla prima allenante (20 · 15 · 5): la riga dice cosa togliere e mettere
      expect(plain(screen.getByTestId('rest-plates'))).toBe('Togli 20 · aggiungi 15 · 5 · diventa 20 · 15 · 5 per lato');
      click('Salta timer');
      expect(plain(screen.getByTestId('plates-line')).startsWith('Per lato 20 · 15 · 5')).toBe(true);
    });

    it('con il peso suggerito spento non ci sono pesi previsti: i dischi più grandi, come prima', async () => {
      account.user = { focus_tools: { suggested_weight: false } };
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      expect(plain(screen.getByTestId('plates-line'))).toBe('Per lato 20 · 20');
      await openFromLine();
      expect(platesDialog().queryByText(NOTE)).toBeNull();
    });

    it('senza storico: i dischi più grandi', async () => {
      withDay(stayDay());
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      expect(plain(screen.getByTestId('plates-line'))).toBe('Per lato 20 · 20');
    });

    it('cambiare il bilanciere ricalcola il piano: con l\'olimpico leggero da 15 kg i 100 kg previsti sono 20 · 15 · 5 · 2,5', async () => {
      withDay(stayDay());
      stayHistory();
      await startDay('Push');
      await openFromLine();
      await chooseBar('Olimpico leggero 15 kg');
      expect(platesDialog().getByRole('group', { name: 'Per lato: 1 da 20 kg, 1 da 15 kg, 1 da 5 kg, 1 da 2,5 kg' })).toBeTruthy();
      expect(platesDialog().getByText(NOTE)).toBeTruthy();
    });
  });

  describe('la scelta del bilanciere', () => {
    it('resta per l\'esercizio durante la sessione e va nella bozza', async () => {
      withDay(barbell);
      await startDay('Push');
      fireEvent.change(weightField(), { target: { value: '100' } });
      await openPlates();
      expect(barText()).toBe('Olimpico 20 kg');
      await chooseBar('EZ 10 kg');
      expect(platesDialog().getByRole('group', { name: 'Per lato: 2 da 20 kg, 1 da 5 kg' })).toBeTruthy();
      expect(draft().sessionBars).toEqual({ 3: 'ez' });
      await closePlates();
      await openPlates();
      expect(barText()).toBe('EZ 10 kg');
    });

    it('senza scelte la bozza ha una mappa vuota', async () => {
      withDay(barbell);
      await startDay('Push');
      doSet();
      expect(draft().sessionBars).toEqual({});
    });

    it('ogni esercizio ha il suo: la scelta fatta per uno non cambia l\'altro', async () => {
      withDay(barbell, machine);
      await startDay('Push');
      await openPlates();
      await chooseBar('Trap bar 25 kg');
      await closePlates();
      await chooseAction('Salta esercizio');
      await advance(1);
      expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
      await openPlates();
      expect(barText()).toBe('Senza bilanciere');
    });

    it('la scelta già ricordata nell\'account è quella di partenza; la scelta della sessione vince', async () => {
      account.user = { exercise_bars: { 3: 'ez' } };
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      expect(barText()).toBe('EZ 10 kg');
      await chooseBar('Trap bar 25 kg');
      await closePlates();
      await openPlates();
      expect(barText()).toBe('Trap bar 25 kg');
    });

    it('un bilanciere eliminato dalle preferenze: si torna al predefinito dell\'attrezzo', async () => {
      account.user = { exercise_bars: { 3: 'c1' }, plate_setup: null };
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      expect(barText()).toBe('Olimpico 20 kg');
    });

    it('riprendendo una bozza con la scelta, la scelta c\'è ancora', async () => {
      const day = { id: 1, name: 'Push', exercises: [barbell] };
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ...savedDraft, activePlan: { id: 5, name: 'Push Pull', days: [day] }, selectedDay: day, selectedDayId: 1, sessionBars: { 3: 'ez' },
      }));
      await mount();
      click('Riprendi allenamento');
      await openPlates();
      expect(barText()).toBe('EZ 10 kg');
    });

    it('una bozza di prima, senza il campo, riprende lo stesso e vale la mappa vuota', async () => {
      const day = { id: 1, name: 'Push', exercises: [barbell] };
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...savedDraft, activePlan: { id: 5, name: 'Push Pull', days: [day] }, selectedDay: day, selectedDayId: 1 }));
      await mount();
      expect(screen.getByText('Allenamento in sospeso')).toBeTruthy();
      click('Riprendi allenamento');
      expect(draft().sessionBars).toEqual({});
      await openPlates();
      expect(barText()).toBe('Olimpico 20 kg');
      await chooseBar('EZ 10 kg');
      expect(draft().sessionBars).toEqual({ 3: 'ez' });
    });

    it('un personalizzato eliminato dalle preferenze e ricreato con lo stesso id non si riprende la scelta della sessione', async () => {
      account.user = { plate_setup: { kg: { bars: { c1: 16 } }, custom: [{ id: 'c1', name: 'Casa' }] } };
      responses['update_settings.php'] = () => {
        const [, init] = fetchMock.mock.calls.filter(([url]) => url.includes('update_settings.php')).at(-1);
        return json({ success: true, plate_setup: JSON.parse(init.body).plate_setup, exercise_bars: {} });
      };
      const editor = () => within(screen.getByRole('dialog', { name: 'Bilancieri e dischi' }));
      const editAndSave = async (edit) => {
        fireEvent.click(platesDialog().getByRole('button', { name: 'Bilancieri e dischi' }));
        await advance(0.5);
        edit();
        await act(async () => { fireEvent.click(editor().getByRole('button', { name: 'Salva' })); });
        await advance(0.5);
      };
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('Casa 16 kg');
      expect(draft().sessionBars).toEqual({ 3: 'c1' });
      await editAndSave(() => fireEvent.click(editor().getByRole('button', { name: 'Elimina Casa' })));
      expect(barText()).toBe('Olimpico 20 kg');
      await editAndSave(() => {
        fireEvent.click(editor().getByRole('button', { name: 'Aggiungi bilanciere' }));
        fireEvent.change(editor().getByRole('textbox', { name: 'Nome' }), { target: { value: 'Trap di casa' } });
        fireEvent.change(editor().getByRole('textbox', { name: 'Peso: Trap di casa' }), { target: { value: '25' } });
      });
      expect(account.user.plate_setup.custom).toEqual([{ id: 'c1', name: 'Trap di casa' }]);
      expect(barText()).toBe('Olimpico 20 kg');
      expect(draft().sessionBars).toEqual({});
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      await save();
      expect('exercise_bars' in saveCalls()[0]).toBe(false);
      expect(account.user.exercise_bars).toEqual({});
    }, 15000);

    it('abbandonando la sessione la scelta si perde con la bozza', async () => {
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      click('Esci dall\'allenamento');
      click('Esci');
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });
  });

  describe('il salvataggio dell\'allenamento', () => {
    it('senza scelte il corpo non ha exercise_bars', async () => {
      withDay(barbell);
      await startDay('Push');
      doSet();
      click('Salta timer');
      doSet();
      await save();
      expect(saveCalls()).toHaveLength(1);
      expect('exercise_bars' in saveCalls()[0]).toBe(false);
    });

    it('con una scelta il corpo porta la mappa esercizio → bilanciere', async () => {
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      await save();
      expect(saveCalls()[0].exercise_bars).toEqual({ 3: 'ez' });
    });

    it('un invio ripetuto dello stesso allenamento porta la stessa chiave e la stessa mappa', async () => {
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      let attempts = 0;
      responses['record_workout.php'] = () => { attempts += 1; return attempts === 1 ? json({ message: 'no' }, 500) : json({ success: true, id: 77 }); };
      await save();
      await save();
      const [first, second] = saveCalls();
      expect(saveCalls()).toHaveLength(2);
      expect(second.idempotency_key).toBe(first.idempotency_key);
      expect(second.exercise_bars).toEqual({ 3: 'ez' });
      expect(first.exercise_bars).toEqual(second.exercise_bars);
    });

    it('dopo il salvataggio l\'account in memoria ha la scelta, senza ricaricare e senza toccare le altre', async () => {
      account.user = { exercise_bars: { 7: 'none' } };
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      await save();
      expect(account.user.exercise_bars).toEqual({ 7: 'none', 3: 'ez' });
    });

    it('solo gli esercizi con almeno una serie salvata: la scelta per uno saltato non entra nell\'account', async () => {
      withDay(barbell, machine);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      await advance(1);
      expect(screen.getByRole('heading', { name: 'Croci' })).toBeTruthy();
      await openPlates();
      await chooseBar('Olimpico 20 kg');
      await closePlates();
      await chooseAction('Salta esercizio');
      await advance(1);
      await save();
      // Il corpo manda tutta la mappa (il server tiene gli esercizi salvati); la memoria applica la stessa regola
      expect(saveCalls()[0].exercise_bars).toEqual({ 3: 'ez', 4: 'olympic' });
      expect(saveCalls()[0].workout_records.map((r) => r.exercise_id)).toEqual([3, 3]);
      expect(account.user.exercise_bars).toEqual({ 3: 'ez' });
    });

    it('una scelta per un bilanciere che l\'account non ha (bozza ripresa) non entra nell\'account in memoria', async () => {
      const day = { id: 1, name: 'Push', exercises: [barbell] };
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ...savedDraft, activePlan: { id: 5, name: 'Push Pull', days: [day] }, selectedDay: day, selectedDayId: 1, sessionBars: { 3: 'c9' },
      }));
      await mount();
      click('Riprendi allenamento');
      doSet();
      await save();
      expect(saveCalls()).toHaveLength(1);
      expect(saveCalls()[0].workout_records.map((r) => r.exercise_id)).toEqual([3, 3]);
      expect(account.user?.exercise_bars?.[3]).toBeUndefined();
    });

    it('un salvataggio fallito non cambia l\'account in memoria', async () => {
      account.user = { exercise_bars: {} };
      responses['record_workout.php'] = () => json({ message: 'no' }, 500);
      withDay(barbell);
      await startDay('Push');
      await openPlates();
      await chooseBar('EZ 10 kg');
      await closePlates();
      doSet();
      click('Salta timer');
      doSet();
      await save();
      expect(account.user.exercise_bars).toEqual({});
    });
  });
});

describe('Percentuali in Focus: voce del menu «⋯» e finestra (#149)', () => {
  const bench8 = { ...bench, equipment: 'manubri' };
  const withDay = (...exercises) => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises }] }] });
  };
  // Storico: la più recente per prima (come lo manda il server); ogni voce è una sessione di «Panca piana» (exercise_id 3)
  const history = (...sessions) => {
    responses['workout_history/read.php'] = () => json({
      records: sessions.map((sets, i) => ({ id: 100 - i, date: `2026-10-${String(20 - i).padStart(2, '0')}`, exercises: [{ exercise_id: 3, name: 'Panca piana', sets }] })),
    });
  };
  const percentDialog = () => within(screen.getByRole('dialog', { name: 'Percentuali' }));
  const hasMenuItem = (name) => {
    openMenu();
    const found = screen.queryByRole('menuitem', { name }) !== null;
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    return found;
  };
  const loads = () => percentDialog().getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent.replace(/\u00a0/g, ' '));

  describe('la voce «Percentuali»', () => {
    it('con uno storico con peso c\'è, dopo «Salta esercizio» e prima di «Cambia esercizio»', async () => {
      withDay(bench8);
      history([{ weight: 60, reps: '8' }]);
      await startDay('Push');
      openMenu();
      expect(screen.getAllByRole('menuitem').map((item) => item.textContent.replace(/Plus$/, ''))).toEqual(['Salta esercizio', 'Percentuali', 'Cambia esercizio', 'Aggiungi esercizio']);
    });

    it('a bilanciere sta subito dopo «Dischi»', async () => {
      withDay({ ...bench, equipment: 'bilanciere' });
      history([{ weight: 60, reps: '8' }]);
      await startDay('Push');
      openMenu();
      expect(screen.getAllByRole('menuitem').map((item) => item.textContent.replace(/Plus$/, ''))).toEqual(['Salta esercizio', 'Dischi', 'Percentuali', 'Cambia esercizio', 'Aggiungi esercizio']);
    });

    it('senza storico la voce non c\'è', async () => {
      withDay(bench8);
      await startDay('Push');
      expect(hasMenuItem('Percentuali')).toBe(false);
    });

    it('con uno storico solo a corpo libero (serie senza peso) la voce non c\'è', async () => {
      withDay(bench8);
      history([{ weight: 0, reps: '15' }, { weight: 0, reps: '12' }]);
      await startDay('Push');
      expect(hasMenuItem('Percentuali')).toBe(false);
    });

    it('con un solo riscaldamento nello storico la voce non c\'è: il riscaldamento non conta', async () => {
      withDay(bench8);
      history([{ weight: 40, reps: '10', is_warmup: true }]);
      await startDay('Push');
      expect(hasMenuItem('Percentuali')).toBe(false);
    });

    it('le serie della sessione in corso non contano: dopo una serie fatta, senza storico, la voce non c\'è', async () => {
      withDay(bench8);
      await startDay('Push');
      doSet('100', '5');
      click('Salta timer');
      expect(hasMenuItem('Percentuali')).toBe(false);
    });

    it('c\'è anche in riscaldamento', async () => {
      withDay({ ...bench8, planned_sets: plannedSets(1, times(2, { min: 8, max: 10 })) });
      history([{ weight: 60, reps: '8' }]);
      await startDay('Push');
      openMenu();
      expect(menuItem('Salta riscaldamento')).toBeTruthy();
      expect(menuItem('Percentuali')).toBeTruthy();
    });

    it('è la voce dell\'esercizio in corso: all\'esercizio successivo, senza storico, non c\'è più', async () => {
      withDay(bench8, { ...fly, equipment: 'cavi' });
      history([{ weight: 60, reps: '8' }]);
      await startDay('Push');
      expect(hasMenuItem('Percentuali')).toBe(true);
      await chooseAction('Salta esercizio');
      expect(screen.getByText('Croci')).toBeTruthy();
      expect(hasMenuItem('Percentuali')).toBe(false);
    });
  });

  describe('la finestra', () => {
    it('si apre a menu chiuso con titolo, nome dell\'esercizio e la tabella dal miglior 1RM; alla chiusura il fuoco torna su «⋯»', async () => {
      withDay(bench8);
      // 60 × 8 → 76 kg; 70 × 5 → 81,7 kg: il migliore è 81,7
      history([{ weight: 60, reps: '8' }], [{ weight: 70, reps: '5' }]);
      await startDay('Push');
      await chooseAction('Percentuali');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(percentDialog().getByText('Panca piana')).toBeTruthy();
      expect(percentDialog().getByText('81,7 kg')).toBeTruthy();
      // manubri: passo 0,5 kg. 81,7 × 100 / 95 / 90 / 85 / 80 / 75 / 70 / 65 / 60 %
      expect(loads()).toEqual(['81,5 kg', '77,5 kg', '73,5 kg', '69,5 kg', '65,5 kg', '61,5 kg', '57 kg', '53 kg', '49 kg']);
      fireEvent.click(percentDialog().getByRole('button', { name: 'Chiudi' }));
      await advance(0.5);
      expect(screen.queryByRole('dialog', { name: 'Percentuali' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
    });

    it('a bilanciere il carico è a passi di 2,5 kg', async () => {
      withDay({ ...bench, equipment: 'bilanciere' });
      history([{ weight: 100, reps: '1' }]);
      await startDay('Push');
      await chooseAction('Percentuali');
      // 100 × (1 + 1/30) = 103,3
      expect(loads()).toEqual(['102,5 kg', '97,5 kg', '92,5 kg', '87,5 kg', '82,5 kg', '77,5 kg', '72,5 kg', '67,5 kg', '62,5 kg']);
    });

    it('in libbre i carichi sono in libbre', async () => {
      account.weightUnit = 'lb';
      withDay({ ...bench, equipment: 'bilanciere' });
      history([{ weight: 100, reps: '1' }]);
      await startDay('Push');
      await chooseAction('Percentuali');
      // 103,3 kg = 227,75 lb: a passi di 5 lb
      expect(loads()[0]).toBe('230 lb');
      expect(percentDialog().getByText('227,75 lb')).toBeTruthy();
    });

    it('conta solo il miglior 1RM delle ultime quattro sessioni: una quinta, più vecchia e più pesante, resta fuori', async () => {
      withDay(bench8);
      history([{ weight: 50, reps: '10' }], [{ weight: 50, reps: '10' }], [{ weight: 50, reps: '10' }], [{ weight: 50, reps: '10' }], [{ weight: 200, reps: '10' }]);
      await startDay('Push');
      await chooseAction('Percentuali');
      // 50 × (1 + 10/30) = 66,7
      expect(percentDialog().getByText('66,7 kg')).toBeTruthy();
    });

    it('le serie della sessione in corso non cambiano la tabella (dallo storico) e la finestra è di sola lettura', async () => {
      withDay(bench8);
      // 60 × 8 → 76 kg nello storico; la serie fatta adesso (100 × 5 → 116,7 kg) non conta
      history([{ weight: 60, reps: '8' }]);
      await startDay('Push');
      doSet('100', '5');
      click('Salta timer');
      await chooseAction('Percentuali');
      expect(percentDialog().getByText('1RM stimato').nextElementSibling.textContent).toBe('76 kg');
      expect(percentDialog().queryByText('116,7 kg')).toBeNull();
      expect(percentDialog().queryByRole('textbox')).toBeNull();
      expect(percentDialog().queryByRole('spinbutton')).toBeNull();
    });
  });
});

describe('ultima serie con la tastiera aperta: il fuoco lascia il campo prima del cambio di schermata', () => {
  const weightField = () => screen.getByLabelText('Peso (kg)');
  const h1 = () => screen.getByRole('heading', { level: 1 });
  // I titoli che prendono il fuoco, con il titolo che c'era in pagina in quel momento: se il fuoco passa al titolo prima che
  // React cambi la schermata, il titolo è ancora quello dell'esercizio che si lascia
  const watchHeadingFocus = () => {
    const seen = [];
    const onFocus = (event) => { if (event.target.tagName === 'H1') seen.push(event.target.textContent); };
    document.addEventListener('focusin', onFocus, true);
    onTestFinished(() => document.removeEventListener('focusin', onFocus, true));
    return seen;
  };
  const lastSetOfBench = async () => {
    await startDay('Push completo');
    doSet();
    click('Salta timer');
    touchWeight();
  };

  it('verso l\'esercizio dopo: all\'istante della conferma il fuoco va sul titolo, e il campo non lo riprende', async () => {
    await lastSetOfBench();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    doSet();
    expect(document.activeElement).toBe(h1());
    expect(h1().textContent).toBe('Panca piana');
    // Nell'esercizio nuovo si parte dall'alto, col titolo visibile
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(document.activeElement).toBe(h1());
  });

  it('verso il riepilogo: il titolo dell\'esercizio prende il fuoco prima che la schermata cambi', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    // Il titolo toglie il fuoco al campo alla conferma
    touchWeight();
    const seen = watchHeadingFocus();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    doSet();
    expect(seen).toEqual(['Panca piana', 'Riepilogo']);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(document.activeElement).toBe(h1());
  });

  it('dalla finestra delle ripetizioni alte (Sì, confermo): il fuoco non torna al campo', async () => {
    await lastSetOfBench();
    fireEvent.change(weightField(), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '45' } });
    click('Conferma serie');
    await advance(0.5);
    expect(screen.getByRole('dialog')).toBeTruthy();
    click('Sì, confermo');
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(document.activeElement).toBe(h1());
  });

  it('dalla finestra delle ripetizioni alte verso il riepilogo: il fuoco va sul titolo del riepilogo', async () => {
    await startDay('Push');
    doSet();
    click('Salta timer');
    fireEvent.change(weightField(), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: '45' } });
    click('Conferma serie');
    await advance(0.5);
    click('Sì, confermo');
    await advance(0.5);
    expect(document.activeElement).toBe(h1());
    expect(h1().textContent).toBe('Riepilogo');
  });

  it('tra due serie dello stesso esercizio il fuoco resta nel campo del peso', async () => {
    account.user = { rest_timer_enabled: false };
    responses['user/read.php'] = () => json({ email_verified: true, email_verification: null, pending_email: null, tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, rest_timer_enabled: false, features: [] });
    await startDay('Push completo');
    touchWeight();
    doSet();
    expect(screen.queryByRole('heading', { name: 'Recupero' })).toBeNull();
    expect(document.activeElement).toBe(weightField());
  });
});

// L'ultima serie con un tocco vero: il fuoco si sposta già al mousedown, quindi al click il campo spesso non ha più il fuoco ma la
// tastiera è ancora aperta (si chiude dopo). La schermata nuova compare solo a tastiera chiusa, con lo stesso tetto di tempo
describe('ultima serie: la schermata nuova aspetta la tastiera chiusa', () => {
  const weightField = () => screen.getByLabelText('Peso (kg)');
  const h1 = () => screen.getByRole('heading', { level: 1 });
  const fill = (weight = '60', reps = '8') => {
    fireEvent.change(weightField(), { target: { value: weight } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: reps } });
  };
  const confirm = (options) => tap(screen.getByRole('button', { name: 'Conferma serie' }), options);
  const loggedSets = () => JSON.parse(localStorage.getItem(DRAFT_KEY)).completedSets[9]?.length ?? 0;
  // Da cosa riparte la ripresa della bozza (senza orari, che cambiano a ogni giro)
  const resumeState = ({ completedSets, skippedExercises, currentExerciseIndex, currentSetIndex, phase }) =>
    ({ completedSets: Object.fromEntries(Object.entries(completedSets).map(([id, sets]) => [id, sets.map(({ setNumber, weight, reps }) => ({ setNumber, weight, reps }))])), skippedExercises, currentExerciseIndex, currentSetIndex, phase });
  // All'ultima serie di Panca piana (giorno con due esercizi, o uno solo per il riepilogo), con la tastiera aperta se c'è il viewport
  const toLastSet = async (day, viewport) => {
    await startDay(day);
    doSet();
    click('Salta timer');
    touchWeight();
    viewport?.setKeyboard(300);
    fill();
  };

  it('senza tastiera il secondo tocco nei 200 ms dell\'esercizio non registra la serie due volte', async () => {
    await toLastSet('Push completo');
    confirm();
    confirm();
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(loggedSets()).toBe(2);
  });

  it.each(FOCUS_CASES)('esercizio dopo, tocco con il fuoco %s: subito il fuoco sul titolo, la schermata cambia solo a tastiera chiusa', async (focus) => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm({ focus });
    expect(document.activeElement).toBe(h1());
    await advance(0.3);
    expect(h1().textContent).toBe('Panca piana');
    // I 200 ms dal tocco sono già passati: a tastiera chiusa entra subito
    viewport.setKeyboard(0);
    await advance(0.01);
    expect(h1().textContent).toBe('Croci');
  });

  it.each(FOCUS_CASES)('riepilogo, tocco con il fuoco %s: la schermata cambia solo a tastiera chiusa, e subito, senza i 200 ms', async (focus) => {
    const viewport = installViewport();
    await toLastSet('Push', viewport);
    confirm({ focus });
    expect(document.activeElement).toBe(h1());
    await advance(0.3);
    expect(h1().textContent).toBe('Panca piana');
    viewport.setKeyboard(0);
    expect(h1().textContent).toBe('Riepilogo');
    expect(document.activeElement).toBe(h1());
  });

  it('se la tastiera non si chiude la schermata cambia comunque, dopo il tetto di tempo e non prima', async () => {
    const viewport = installViewport();
    await toLastSet('Push', viewport);
    confirm();
    await advance(0.4);
    expect(h1().textContent).toBe('Panca piana');
    await advance(0.2);
    expect(h1().textContent).toBe('Riepilogo');
  });

  it('con la tastiera chiusa i tempi sono quelli di oggi: riepilogo subito, esercizio dopo 200 ms', async () => {
    installViewport();
    await toLastSet('Push');
    confirm();
    expect(h1().textContent).toBe('Riepilogo');
    cleanup();
    localStorage.clear();
    installViewport();
    await toLastSet('Push completo');
    confirm();
    await advance(0.19);
    expect(h1().textContent).toBe('Panca piana');
    await advance(0.02);
    expect(h1().textContent).toBe('Croci');
  });

  it('un secondo tocco su «Conferma serie» durante l\'attesa non registra la serie due volte', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    confirm();
    await advance(0.3);
    confirm({ focus: 'field' });
    viewport.setKeyboard(0);
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(loggedSets()).toBe(2);
  });

  it('un secondo tocco durante l\'attesa non salta nemmeno l\'esercizio dopo', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    confirm();
    viewport.setKeyboard(0);
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    // Panca piana è fatta, non saltata; Croci è la serie 1 di 2
    expect(screen.getByText(/Esercizio 2 di 2/)).toBeTruthy();
  });

  it('dalla finestra delle ripetizioni alte: un secondo «Sì, confermo» durante l\'attesa non registra due volte', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    fill('60', '45');
    confirm();
    await advance(0.5);
    const yes = screen.getByRole('button', { name: 'Sì, confermo' });
    tap(yes);
    tap(yes);
    viewport.setKeyboard(0);
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(loggedSets()).toBe(2);
  });

  it('fatto il cambio si può registrare la serie nell\'esercizio nuovo: la guardia non resta alzata', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    viewport.setKeyboard(0);
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    doSet('30', '12');
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY)).completedSets[10]).toHaveLength(1);
  });

  it('dalla finestra delle ripetizioni alte il campo riprende il fuoco durante l\'attesa, ma a tastiera chiusa il fuoco è sul titolo prima dei 200 ms', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    fill('60', '45');
    confirm();
    await advance(0.5);
    tap(screen.getByRole('button', { name: 'Sì, confermo' }));
    await advance(0.3);
    viewport.setKeyboard(0);
    expect(['INPUT', 'TEXTAREA']).not.toContain(document.activeElement.tagName);
    expect(document.activeElement).toBe(h1());
  });

  it('smontato durante l\'attesa la schermata non cambia e la bozza ha la serie una volta', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    const waiting = JSON.stringify(draft().completedSets);
    cleanup();
    viewport.setKeyboard(0);
    await advance(1);
    expect(JSON.stringify(draft().completedSets)).toEqual(waiting);
    expect(loggedSets()).toBe(2);
  });

  it('«Salta esercizio» dal menu: a cambio fatto il fuoco resta su «⋯», dove l\'ha riportato il menu', async () => {
    await startDay('Push completo');
    await chooseAction('Salta esercizio');
    await advance(0.5);
    expect(h1().textContent).toBe('Croci');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Altre azioni' }));
  });

  it('smontato durante l\'attesa l\'ascoltatore messo dall\'attesa del cambio viene tolto', async () => {
    const viewport = installViewport();
    const add = vi.spyOn(viewport.viewport, 'addEventListener');
    const remove = vi.spyOn(viewport.viewport, 'removeEventListener');
    await toLastSet('Push completo', viewport);
    add.mockClear();
    confirm();
    const added = add.mock.calls.filter(([type]) => type === 'resize').map(([, listener]) => listener);
    expect(added).toHaveLength(1);
    remove.mockClear();
    cleanup();
    expect(remove.mock.calls.map(([, listener]) => listener)).toContain(added[0]);
  });

  it('smontato durante l\'attesa la bozza è la stessa che si salva smontando nei 200 ms senza tastiera', async () => {
    installViewport();
    await toLastSet('Push completo');
    confirm();
    const within200 = resumeState(draft());
    cleanup();
    await advance(1);
    localStorage.clear();
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    const waiting = resumeState(draft());
    cleanup();
    expect(waiting).toEqual(within200);
  });
});

// Mentre l'esercizio cambia (tastiera da chiudere, poi i 200 ms) i bottoni che aprono una finestra aspettano la schermata nuova: il menu
// aperto sull'esercizio vecchio si ridisegnerebbe sotto il dito (le voci salgono di un posto, «Salta serie» sparisce)
describe('cambio di esercizio in corso: le finestre si aprono a cambio finito', () => {
  const weightField = () => screen.getByLabelText('Peso (kg)');
  // hidden: con un menu aperto il resto della pagina è nascosto agli ausili
  const h1 = () => screen.getByRole('heading', { level: 1, hidden: true });
  const more = () => screen.getByRole('button', { name: 'Altre azioni' });
  const confirm = (options) => tap(screen.getByRole('button', { name: 'Conferma serie' }), options);
  const items = () => screen.queryAllByRole('menuitem').map((item) => item.textContent.trim());
  const loggedSets = () => JSON.parse(localStorage.getItem(DRAFT_KEY)).completedSets[9]?.length ?? 0;
  const fill = (weight = '60', reps = '8') => {
    fireEvent.change(weightField(), { target: { value: weight } });
    fireEvent.change(screen.getByLabelText('Ripetizioni'), { target: { value: reps } });
  };
  // Le voci del menu nell'istante in cui compare (a passi di 10 ms): è lì che si vede se è già quello dell'esercizio nuovo
  const itemsWhenMenuAppears = async () => {
    for (let i = 0; i < 100 && !screen.queryByRole('menu'); i++) await advance(0.01);
    return { first: items(), title: h1().textContent };
  };
  // All'ultima serie di Panca piana (menu con «Salta serie»); Croci è la prima serie (senza «Salta serie»)
  const toLastSet = async (day, viewport) => {
    await startDay(day);
    doSet();
    click('Salta timer');
    touchWeight();
    viewport?.setKeyboard(300);
    fill();
  };

  it('«⋯» durante l\'attesa della tastiera: il menu si apre con le voci dell\'esercizio nuovo e non cambia più', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    await advance(0.1);
    tap(more());
    expect(screen.queryByRole('menu')).toBeNull();
    viewport.setKeyboard(0);
    const { first, title } = await itemsWhenMenuAppears();
    expect(title).toBe('Croci');
    expect(first).not.toContain('Salta serie');
    expect(first.length).toBeGreaterThan(0);
    await advance(1);
    expect(items()).toEqual(first);
  });

  it('«⋯» a tastiera chiusa nei 200 ms del cambio: il menu aspetta l\'esercizio nuovo', async () => {
    installViewport();
    await toLastSet('Push completo');
    confirm();
    await advance(0.15);
    tap(more());
    expect(screen.queryByRole('menu')).toBeNull();
    const { first, title } = await itemsWhenMenuAppears();
    expect(title).toBe('Croci');
    expect(first).not.toContain('Salta serie');
    expect(first.length).toBeGreaterThan(0);
    await advance(1);
    expect(items()).toEqual(first);
  });

  it('ordine inverso: «⋯» in attesa della tastiera, poi «Conferma serie»: il menu è quello dell\'esercizio nuovo', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    tap(more());
    confirm();
    viewport.setKeyboard(0);
    const { first, title } = await itemsWhenMenuAppears();
    expect(title).toBe('Croci');
    expect(first).not.toContain('Salta serie');
    expect(first.length).toBeGreaterThan(0);
    await advance(1);
    expect(items()).toEqual(first);
  });

  it('i 200 ms contano dal tocco su «Conferma serie», non dalla chiusura della tastiera', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    await advance(0.1);
    viewport.setKeyboard(0);
    await advance(0.09);
    expect(h1().textContent).toBe('Panca piana');
    await advance(0.02);
    expect(h1().textContent).toBe('Croci');
  });

  it('se i 200 ms sono già passati alla chiusura della tastiera, l\'esercizio nuovo entra subito', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    await advance(0.4);
    viewport.setKeyboard(0);
    await advance(0.01);
    expect(h1().textContent).toBe('Croci');
  });

  it('pallini durante il cambio: la finestra «Serie fatte» è quella dell\'esercizio nuovo', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    await advance(0.1);
    tap(screen.getByRole('button', { name: /^Serie fatte/ }));
    viewport.setKeyboard(0);
    expect(screen.queryByRole('dialog', { name: 'Serie fatte' })).toBeNull();
    await advance(0.5);
    const dialog = screen.getByRole('dialog', { name: 'Serie fatte' });
    expect(h1().textContent).toBe('Croci');
    expect(dialog.textContent).not.toContain('60');
  });

  it('verso il riepilogo: nessun menu si apre, e nessuna attesa resta appesa', async () => {
    const viewport = installViewport();
    await toLastSet('Push', viewport);
    confirm();
    tap(more());
    viewport.setKeyboard(0);
    await advance(1);
    expect(h1().textContent).toBe('Riepilogo');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(h1());
    // Nessun cambio rimasto in corso: un'attesa nuova parte subito
    const run = vi.fn();
    expect(afterKeyboardCloses(run, { stillScreen: true })).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('la riga dei dischi non c\'è più nell\'esercizio nuovo: la finestra «Dischi» non si apre', async () => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises: [{ ...bench, equipment: 'bilanciere', planned_sets: plannedSets(0, [{ min: 5, max: 5 }, { min: 8, max: 8 }]) }, fly] }] }] });
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 100, reps: '5' }, { weight: 85, reps: '8' }] }] }] });
    const viewport = installViewport();
    await toLastSet('Push', viewport);
    const row = within(screen.getByTestId('plates-line')).getAllByRole('button')[0];
    confirm();
    tap(row);
    viewport.setKeyboard(0);
    await advance(1);
    expect(h1().textContent).toBe('Croci');
    expect(screen.queryByTestId('plates-line')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('fatto il cambio un bottone si apre subito: la condizione non resta alzata', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    viewport.setKeyboard(0);
    await advance(0.5);
    tap(more());
    expect(items().length).toBeGreaterThan(0);
  });

  it('smontato durante il cambio e riaperto Focus: il menu si apre subito', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    cleanup();
    viewport.setKeyboard(0);
    localStorage.clear();
    await startDay('Push completo');
    tap(more());
    expect(items().length).toBeGreaterThan(0);
  });

  it('smontato durante il cambio nessun cambio resta in corso, nemmeno per chi aspetta senza una sessione nuova', async () => {
    const viewport = installViewport();
    await toLastSet('Push completo', viewport);
    confirm();
    cleanup();
    viewport.setKeyboard(0);
    const run = vi.fn();
    expect(afterKeyboardCloses(run, { stillScreen: true })).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  describe('ripetizioni alte', () => {
    const yes = () => screen.queryByRole('button', { name: 'Sì, confermo' });
    it.each(FOCUS_CASES)('tocco con il fuoco %s: la finestra si apre a tastiera chiusa e alla chiusura il fuoco torna su «Conferma serie»', async (focus) => {
      const viewport = installViewport();
      await toLastSet('Push completo', viewport);
      fill('60', '45');
      confirm({ focus });
      expect(yes()).toBeNull();
      viewport.setKeyboard(0);
      await advance(0.5);
      expect(yes()).toBeTruthy();
      expect(['INPUT', 'TEXTAREA']).not.toContain(document.activeElement.tagName);
      fireEvent.keyDown(yes(), { key: 'Escape' });
      await advance(0.5);
      expect(yes()).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Conferma serie' }));
      expect(loggedSets()).toBe(1);
    });

    it('un secondo tocco nell\'attesa non apre due volte e non registra niente', async () => {
      const viewport = installViewport();
      await toLastSet('Push completo', viewport);
      fill('60', '45');
      confirm({ focus: 'field' });
      confirm({ focus: 'field' });
      viewport.setKeyboard(0);
      await advance(0.5);
      expect(screen.queryAllByRole('button', { name: 'Sì, confermo' })).toHaveLength(1);
      expect(loggedSets()).toBe(1);
    });
  });
});

describe('finestre aperte dalla schermata della serie con la tastiera dell\'iPhone aperta', () => {
  const withDay = (...exercises) => {
    responses['read_plans.php'] = () => json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [{ id: 1, name: 'Push', exercises }] }] });
  };
  // Tastiera aperta con il peso a fuoco, come dopo aver scritto nel campo
  const keyboardUp = async () => {
    const viewport = installViewport();
    await startDay('Push');
    touchWeight();
    viewport.setKeyboard(300);
    return viewport;
  };
  const withPlates = async () => {
    withDay({ ...bench, equipment: 'bilanciere', planned_sets: plannedSets(0, [{ min: 5, max: 5 }, { min: 8, max: 8 }]) });
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 100, reps: '5' }, { weight: 85, reps: '8' }] }] }] });
    const viewport = installViewport();
    await startDay('Push');
    touchWeight();
    viewport.setKeyboard(300);
    return viewport;
  };
  const withWhy = async () => {
    account.user = { focus_tools: { plates: false } };
    withDay({ ...bench, equipment: 'bilanciere', planned_sets: plannedSets(0, [{ min: 8, max: 8 }, { min: 8, max: 8 }]) });
    responses['workout_history/read.php'] = () => json({ records: [{ id: 1, date: '2026-10-13', exercises: [{ exercise_id: 3, name: 'Panca piana', sets: [{ weight: 60, reps: '8' }, { weight: 60, reps: '8' }] }] }] });
    const viewport = installViewport();
    await startDay('Push');
    touchWeight();
    viewport.setKeyboard(300);
    return viewport;
  };
  // Cinque gesti dalla schermata della serie: il bottone, la finestra che si apre e cosa serve per prepararli.
  // Il tocco è intero (mousedown con il fuoco che si sposta, poi click), nei due casi: il fuoco passa al bottone o resta sul campo
  const GESTURES = [
    ['pallini: «Serie fatte»', keyboardUp, () => screen.getByRole('button', { name: /^Serie fatte/ }), () => screen.queryByRole('dialog', { name: 'Serie fatte' })],
    ['X di uscita', keyboardUp, () => screen.getByRole('button', { name: 'Esci dall\'allenamento' }), () => screen.queryByRole('dialog')],
    ['riga dei dischi', withPlates, () => within(screen.getByTestId('plates-line')).getAllByRole('button')[0], () => screen.queryByRole('dialog', { name: 'Dischi' })],
    ['«Perché?» del peso suggerito', withWhy, () => screen.getByRole('button', { name: /^(Perché|Why)\?/ }), () => screen.queryByRole('dialog', { name: 'Peso suggerito' })],
    ['«⋯»', keyboardUp, () => screen.getByRole('button', { name: 'Altre azioni' }), () => screen.queryByRole('menu')],
  ];
  describe.each(GESTURES)('%s', (_name, prepare, opener, opened) => {
    it.each(FOCUS_CASES)('tocco con il fuoco %s: si apre a tastiera chiusa, senza campi a fuoco, e alla chiusura il fuoco torna sul bottone', async (focus) => {
      const viewport = await prepare();
      const button = opener();
      tap(button, { focus });
      expect(opened()).toBeNull();
      viewport.setKeyboard(0);
      await advance(0.5);
      const shown = opened();
      expect(shown).toBeTruthy();
      expect(['INPUT', 'TEXTAREA']).not.toContain(document.activeElement.tagName);
      fireEvent.keyDown(shown, { key: 'Escape' });
      await advance(0.5);
      expect(opened()).toBeNull();
      expect(document.activeElement).toBe(opener());
    });
  });

  it('«⋯»: dopo l\'attesa «Salta esercizio» è una voce raggiungibile e il menu non si sposta', async () => {
    const viewport = await keyboardUp();
    tap(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(screen.queryByRole('menu')).toBeNull();
    viewport.setKeyboard(0);
    expect(screen.getByRole('menuitem', { name: 'Salta esercizio' })).toBeTruthy();
  });
});

describe('campi della serie sopra la tastiera dell\'iPhone', () => {
  const weightField = () => screen.getByLabelText('Peso (kg)');
  const repsField = () => screen.getByLabelText('Ripetizioni');
  const confirmButton = () => screen.getByRole('button', { name: 'Conferma serie' });
  const spacer = () => weightField().closest('.MuiContainer-root').nextElementSibling ?? null;
  let scrollY;
  let scrollBy;
  // jsdom non fa il layout: il blocco dai campi a «Conferma serie» sta fra 500 e 760 (coordinate di documento), lo scorrimento sposta tutto
  const placeBlock = () => {
    const fields = weightField().closest('.MuiFormControl-root').parentElement;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const [top, bottom] = this === fields ? [500, 700] : this === confirmButton() ? [690, 760] : [0, 0];
      return { top: top - scrollY, bottom: bottom - scrollY, left: 0, right: 0, width: 0, height: bottom - top };
    });
  };
  beforeEach(() => {
    scrollY = 0;
    scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(({ top }) => { scrollY += top; });
  });

  it('peso a fuoco con la tastiera che si apre: la pagina scorre perché i campi e «Conferma serie» stiano sopra la tastiera', async () => {
    const viewport = installViewport();
    await startDay('Push');
    placeBlock();
    touchWeight();
    viewport.setKeyboard(300);
    expect(scrollBy).toHaveBeenCalledWith({ top: 268, behavior: 'smooth' });
  });

  it('dalle ripetizioni al peso a tastiera aperta non scorre di nuovo; scrivere non fa scorrere', async () => {
    const viewport = installViewport();
    await startDay('Push');
    placeBlock();
    touchWeight();
    viewport.setKeyboard(300);
    act(() => repsField().focus());
    fireEvent.change(repsField(), { target: { value: '8' } });
    act(() => weightField().focus());
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('in fondo alla pagina c\'è uno spazio alto quanto la tastiera finché è aperta, e alla chiusura sparisce', async () => {
    const viewport = installViewport();
    await startDay('Push');
    touchWeight();
    viewport.setKeyboard(300);
    expect(spacer().style.height).toBe('300px');
    viewport.setKeyboard(0);
    expect(spacer().style.height).toBe('0px');
  });

  it('senza tastiera (nessun visualViewport) la pagina non scorre', async () => {
    await startDay('Push');
    act(() => repsField().focus());
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
