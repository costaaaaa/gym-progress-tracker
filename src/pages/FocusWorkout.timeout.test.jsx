// Focus: il salvataggio che non riceve risposta si interrompe a 30 secondi (intercettatore vero di AuthProvider, fetch finto sotto).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FocusWorkout from './FocusWorkout';
import { AuthProvider } from '../context/AuthContext';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { json } from '../test/dom';
import { plannedSets, times } from '../test/plannedSets';

vi.mock('../utils/celebrate', () => ({
  celebrate: () => {}, celebratePR: () => {}, celebrateStreak: () => {}, celebrateLevelUp: () => {},
}));
vi.mock('../utils/analytics', () => ({ track: () => {} }));

const DRAFT_KEY = 'gym_focus_workout_draft';
const original = window.fetch;

const bench = { id: 9, exercise_id: 3, exercise_name: 'Panca piana', planned_sets: plannedSets(0, times(2, { min: 8, max: 10 })), rest: 90, muscle_group: 'petto' };
const pushDay = { id: 1, name: 'Push', exercises: [bench] };

let saves; // [{ body, signal }] di ogni invio a record_workout.php
let saveReply;
const fetchStub = vi.fn((url, init) => {
  if (String(url).includes('record_workout.php')) {
    saves.push({ body: JSON.parse(init.body), signal: init.signal });
    return saveReply(init.signal);
  }
  if (String(url).includes('read_plans.php')) return Promise.resolve(json({ records: [{ id: 5, name: 'Push Pull', is_active: true, days: [pushDay] }] }));
  if (String(url).includes('user/read.php')) return Promise.resolve(json({ success: true, id: 1, username: 'prova', email_verified: true, email_verification: null, pending_email: null, tier: 'free', features: [], rest_timer_enabled: true }));
  return Promise.resolve(json({}, 404));
});

// Nessuna risposta, ma la richiesta si ferma se il suo signal scatta (come fa fetch)
const hang = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 20, 18, 0));
  saves = [];
  window.fetch = fetchStub;
  localStorage.setItem('themeMode', 'light');
  localStorage.setItem('isLoggedIn', 'true');
  localStorage.setItem(DRAFT_KEY, JSON.stringify({
    activePlan: { id: 5, name: 'Push Pull', days: [pushDay] },
    selectedDay: pushDay,
    selectedDayId: 1,
    completedSets: { 9: [{ setNumber: 1, weight: 60, reps: '8', intensity_technique: '' }, { setNumber: 2, weight: 60, reps: '8', intensity_technique: '' }] },
    skippedExercises: [],
    skippedSets: {},
    currentExerciseIndex: 0,
    currentSetIndex: 2,
    workoutNotes: '',
    startTime: new Date(2026, 9, 20, 17, 40).toISOString(),
    idempotencyKey: 'chiave-bozza',
    lastActivityAt: new Date(2026, 9, 20, 17, 45).toISOString(),
    plannedSetsFormat: true,
    phase: 'summary',
  }));
});
afterEach(() => {
  vi.useRealTimers();
  window.fetch = original;
  localStorage.clear();
  vi.restoreAllMocks();
  fetchStub.mockClear();
});

const mountSummary = async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ThemeModeProvider><MemoryRouter><AuthProvider><FocusWorkout /></AuthProvider></MemoryRouter></ThemeModeProvider>
  );
  await advance(0);
  fireEvent.click(screen.getByRole('button', { name: 'Riprendi allenamento' }));
  await advance(0);
};
const save = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva allenamento' })); });
  await advance(0);
};

describe('Focus: salvataggio senza risposta', () => {
  it('dopo 30 secondi si interrompe, compare il testo del server e il secondo invio porta la stessa chiave', async () => {
    saveReply = (signal) => (saves.length === 1 ? hang(signal) : Promise.resolve(json({ success: true, id: 77 })));
    await mountSummary();

    await save();
    expect(saves).toHaveLength(1);
    await advance(29);
    expect(saves[0].signal.aborted).toBe(false);
    expect(screen.queryByText('Il server non risponde. Riprova tra poco.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Salvataggio...' }).disabled).toBe(true);

    await advance(1);
    expect(saves[0].signal.aborted).toBe(true);
    expect(screen.getByText('Il server non risponde. Riprova tra poco.')).toBeTruthy();
    // il pulsante è di nuovo libero: il nuovo tentativo parte
    expect(screen.getByRole('button', { name: 'Salva allenamento' }).disabled).toBe(false);
    await save();
    expect(saves).toHaveLength(2);
    expect(saves[1].body.idempotency_key).toBe('chiave-bozza');
    expect(saves[1].body.idempotency_key).toBe(saves[0].body.idempotency_key);
  });

  it('una risposta che arriva a 29 secondi non viene interrotta', async () => {
    saveReply = () => new Promise((resolve) => setTimeout(() => resolve(json({ success: true, id: 77 })), 29000));
    await mountSummary();

    await save();
    await advance(29);
    await advance(40);
    expect(saves[0].signal.aborted).toBe(false);
    expect(screen.queryByText('Il server non risponde. Riprova tra poco.')).toBeNull();
  });
});
