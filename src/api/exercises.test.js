// Il testo che i chiamanti di api/exercises.js ricevono quando la richiesta non arriva a una risposta: rete assente (letture e scritture),
// tempo massimo scaduto (solo le letture: le scritture di questo modulo non hanno il limite). I rifiuti del server con messaggio e le
// risposte non JSON restano come prima. La fetch è il confine.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createExercise, findSimilarExercises, listAdminExercises, errorMessage } from './exercises';
import { requestTimeoutMs } from '../utils/requestTimeout';
import { json, notJson } from '../test/dom';
import i18n from '../i18n';

const NETWORK = 'Connessione non riuscita. Riprova.';
const SERVER = 'Il server non risponde. Riprova tra poco.';
const reject = (error) => vi.stubGlobal('fetch', vi.fn(() => Promise.reject(error)));
const named = (name) => Object.assign(new Error('x'), { name });

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage('it');
});

describe('api/exercises: quali richieste hanno il tempo massimo', () => {
  const limitOf = async (call) => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ success: true })));
    vi.stubGlobal('fetch', fetchMock);
    await call();
    const [url, init] = fetchMock.mock.calls[0];
    return requestTimeoutMs(new URL(url, window.location.origin), url, init);
  };

  it('le letture ce l\'hanno', async () => {
    expect(await limitOf(() => listAdminExercises())).toBe(30000);
    expect(await limitOf(() => findSimilarExercises('panca'))).toBe(30000);
  });

  it('la creazione no: lì un tempo scaduto non può capitare', async () => {
    expect(await limitOf(() => createExercise('Panca', 'Petto'))).toBeNull();
  });
});

describe('api/exercises: la richiesta che non riceve risposta', () => {
  it('rete assente: il testo di rete, status 0 (lettura e scrittura)', async () => {
    reject(new TypeError('Failed to fetch'));
    expect(await createExercise('Panca', 'Petto')).toEqual({ ok: false, status: 0, data: { message: NETWORK } });
    expect(await findSimilarExercises('panca')).toEqual({ ok: false, status: 0, data: { message: NETWORK } });
  });

  it.each(['TimeoutError', 'AbortError'])('%s (nessuna risposta in 30 secondi): «Il server non risponde», status 0', async (name) => {
    reject(named(name));
    expect(await listAdminExercises()).toEqual({ ok: false, status: 0, data: { message: SERVER } });
  });

  it('errorMessage dà quel testo ai chiamanti', async () => {
    reject(named('TimeoutError'));
    expect(errorMessage(await listAdminExercises())).toBe(SERVER);
  });

  it('il testo segue la lingua del momento', async () => {
    await i18n.changeLanguage('en');
    reject(named('TimeoutError'));
    expect((await listAdminExercises()).data.message).toBe('The server isn\'t responding. Try again shortly.');
    reject(new TypeError('Failed to fetch'));
    expect((await createExercise('Panca', 'Petto')).data.message).toBe('Couldn\'t connect. Try again.');
  });
});

describe('api/exercises: le altre risposte non cambiano', () => {
  it('un rifiuto del server con messaggio: quel messaggio, lo status e il codice', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: false, code: 'too_many_exercises', message: 'Hai già 10 esercizi personali' }, 409))));
    const res = await createExercise('Panca', 'Petto');
    expect(res).toEqual({ ok: false, status: 409, data: { success: false, code: 'too_many_exercises', message: 'Hai già 10 esercizi personali' } });
    expect(errorMessage(res)).toBe('Hai già 10 esercizi personali');
  });

  it('una risposta che non è JSON: ok falso, lo status HTTP, nessun dato (i chiamanti usano il testo generico)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(notJson(504))));
    const res = await createExercise('Panca', 'Petto');
    expect(res).toEqual({ ok: false, status: 504, data: null });
    expect(errorMessage(res)).toBe(i18n.t('exercise.error_generic'));
  });

  it('una risposta riuscita', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: true, exercise: { id: 9 } }, 201))));
    expect(await createExercise('Panca', 'Petto')).toEqual({ ok: true, status: 201, data: { success: true, exercise: { id: 9 } } });
  });
});
