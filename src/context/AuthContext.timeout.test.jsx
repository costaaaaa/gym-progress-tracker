// Tempo massimo di 30 secondi nell'intercettatore di window.fetch: si ferma quando arrivano le intestazioni.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { AuthProvider } from './AuthContext';

const original = window.fetch;
let backend;

// Una richiesta che non riceve mai risposta, ma si interrompe se il suo signal scatta (come fa fetch)
const hang = (input, init) => new Promise((_, reject) => {
  const signal = init?.signal ?? input?.signal;
  signal?.addEventListener('abort', () => reject(signal.reason));
});

// Esito di una promessa, senza aspettarla: 'in corso', 'ok' o l'errore
const track = (promise) => {
  const state = { status: 'in corso' };
  promise.then((value) => { state.status = 'ok'; state.value = value; }, (error) => { state.status = 'rigettata'; state.error = error; });
  return state;
};

const install = async () => {
  render(<AuthProvider><div /></AuthProvider>);
  await waitFor(() => expect(window.fetch).not.toBe(backend));
  vi.useFakeTimers();
};

beforeEach(() => {
  backend = vi.fn(hang);
  window.fetch = backend;
});
afterEach(() => {
  vi.useRealTimers();
  window.fetch = original;
  localStorage.clear();
});

describe('AuthProvider: tempo massimo delle richieste', () => {
  it('una lettura che non risponde si interrompe a 30 secondi e rigetta', async () => {
    await install();
    const call = track(window.fetch('/backend/api/workout/read_plans.php', { credentials: 'include' }));

    await vi.advanceTimersByTimeAsync(29999);
    expect(call.status).toBe('in corso');
    await vi.advanceTimersByTimeAsync(1);
    expect(call.status).toBe('rigettata');
    expect(call.error.name).toBe('TimeoutError');
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    'api/workout/record_workout.php',
    'api/user_stats/create.php',
    'api/user/update_settings.php',
    'api/workout_history/update_set.php',
  ])('la scrittura che si può ripetere (%s) si interrompe a 30 secondi', async (path) => {
    await install();
    const call = track(window.fetch(`/backend/${path}`, { method: 'POST', body: '{}' }));

    await vi.advanceTimersByTimeAsync(30000);
    expect(call.status).toBe('rigettata');
    expect(call.error.name).toBe('TimeoutError');
  });

  it('una risposta che arriva a 29 secondi non viene interrotta, nemmeno se il corpo arriva dopo', async () => {
    let signal;
    backend.mockImplementation((input, init) => {
      signal = init.signal;
      return new Promise((resolve) => setTimeout(() => resolve(new Response('{}', { status: 200 })), 29000));
    });
    await install();
    const call = track(window.fetch('/backend/api/workout/read_plans.php'));

    await vi.advanceTimersByTimeAsync(29000);
    expect(call.status).toBe('ok');
    expect(vi.getTimerCount()).toBe(0); // il timer dei 30 secondi è cancellato: niente lasciato vivo
    await vi.advanceTimersByTimeAsync(60000);
    expect(signal.aborted).toBe(false);
  });

  it('una richiesta che rigetta prima dei 30 secondi non lascia il timer vivo', async () => {
    backend.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    await install();
    const call = track(window.fetch('/backend/api/workout/read_plans.php'));

    await vi.advanceTimersByTimeAsync(10);
    expect(call.status).toBe('rigettata');
    expect(call.error).toBeInstanceOf(TypeError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['cambio password', 'api/user/change_password.php', { method: 'POST' }],
    ['nuova scheda', 'api/workout/create_plan.php', { method: 'POST' }],
    ['nuovo gruppo', 'api/groups/create.php', { method: 'POST' }],
    ['eliminazione dell\'account', 'api/user/delete.php', { method: 'POST' }],
    ['esportazione dei dati', 'api/user/export.php', { method: 'GET' }],
  ])('%s: dopo 30 secondi la richiesta è ancora in corso', async (_name, path, init) => {
    await install();
    const call = track(window.fetch(`/backend/${path}`, init));

    await vi.advanceTimersByTimeAsync(120000);
    expect(call.status).toBe('in corso');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('una richiesta con un suo signal non viene toccata', async () => {
    await install();
    const own = new AbortController();
    const call = track(window.fetch('/backend/api/workout/read_plans.php', { signal: own.signal }));

    await vi.advanceTimersByTimeAsync(120000);
    expect(call.status).toBe('in corso');
    expect(backend.mock.calls[0][1].signal).toBe(own.signal);
    own.abort();
    await vi.advanceTimersByTimeAsync(1);
    expect(call.status).toBe('rigettata');
  });

  it('le richieste verso altri siti non hanno tempo massimo', async () => {
    await install();
    const call = track(window.fetch('https://altro.example/backend/api/workout/read_plans.php'));

    await vi.advanceTimersByTimeAsync(120000);
    expect(call.status).toBe('in corso');
  });

  it('le intestazioni X-Locale e X-Timezone restano anche con il tempo massimo', async () => {
    backend.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));
    await install();

    await window.fetch('/backend/api/workout/read_plans.php', { headers: { 'X-Test': '1' } });

    const headers = new Headers(backend.mock.calls[0][1].headers);
    expect(headers.get('X-Locale')).toBeTruthy();
    expect(headers.get('X-Test')).toBe('1');
    expect(backend.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('un Request GET si interrompe a 30 secondi e conserva il suo signal: se chi chiama lo interrompe, la richiesta si ferma', async () => {
    await install();
    const own = new AbortController();
    const request = new Request(new URL('/backend/api/workout/read_plans.php', window.location.origin), { signal: own.signal });
    const call = track(window.fetch(request));

    await vi.advanceTimersByTimeAsync(1000);
    own.abort();
    await vi.advanceTimersByTimeAsync(1);
    expect(call.status).toBe('rigettata');
    expect(call.error.name).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('un Request GET che non risponde si interrompe a 30 secondi', async () => {
    await install();
    const call = track(window.fetch(new Request(new URL('/backend/api/workout/read_plans.php', window.location.origin))));

    await vi.advanceTimersByTimeAsync(30000);
    expect(call.status).toBe('rigettata');
    expect(call.error.name).toBe('TimeoutError');
  });
});
