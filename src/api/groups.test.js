// Il testo che i chiamanti di api/groups.js ricevono quando la richiesta non arriva a una risposta: rete assente (letture e scritture),
// tempo massimo scaduto (solo le letture: le scritture di questo modulo non hanno il limite). I rifiuti del server con messaggio e le
// risposte non JSON restano come prima. La fetch è il confine.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { listGroups, readGroup, leaveGroup, errorMessage } from './groups';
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

describe('api/groups: quali richieste hanno il tempo massimo', () => {
  const limitOf = async (call) => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ success: true })));
    vi.stubGlobal('fetch', fetchMock);
    await call();
    const [url, init] = fetchMock.mock.calls[0];
    return requestTimeoutMs(new URL(url, window.location.origin), url, init);
  };

  it('le letture ce l\'hanno', async () => {
    expect(await limitOf(() => listGroups())).toBe(30000);
    expect(await limitOf(() => readGroup(7))).toBe(30000);
  });

  it('l\'uscita da un gruppo no: lì un tempo scaduto non può capitare', async () => {
    expect(await limitOf(() => leaveGroup(7))).toBeNull();
  });
});

describe('api/groups: la richiesta che non riceve risposta', () => {
  it('rete assente: il testo di rete, status 0 (lettura e scrittura)', async () => {
    reject(new TypeError('Failed to fetch'));
    expect(await listGroups()).toEqual({ ok: false, status: 0, data: { message: NETWORK } });
    expect(await leaveGroup(7)).toEqual({ ok: false, status: 0, data: { message: NETWORK } });
  });

  it.each(['TimeoutError', 'AbortError'])('%s (nessuna risposta in 30 secondi): «Il server non risponde», status 0', async (name) => {
    reject(named(name));
    expect(await listGroups()).toEqual({ ok: false, status: 0, data: { message: SERVER } });
  });

  it('errorMessage dà quel testo ai chiamanti', async () => {
    reject(named('TimeoutError'));
    expect(errorMessage(await listGroups())).toBe(SERVER);
  });

  it('il testo segue la lingua del momento', async () => {
    await i18n.changeLanguage('en');
    reject(named('TimeoutError'));
    expect((await listGroups()).data.message).toBe('The server isn\'t responding. Try again shortly.');
    reject(new TypeError('Failed to fetch'));
    expect((await listGroups()).data.message).toBe('Couldn\'t connect. Try again.');
  });
});

describe('api/groups: le altre risposte non cambiano', () => {
  it('un rifiuto del server con messaggio: quel messaggio e lo status', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: false, message: 'Non sei membro di questo gruppo' }, 403))));
    const res = await leaveGroup(7);
    expect(res).toEqual({ ok: false, status: 403, data: { success: false, message: 'Non sei membro di questo gruppo' } });
    expect(errorMessage(res)).toBe('Non sei membro di questo gruppo');
  });

  it('una risposta che non è JSON: ok falso, lo status HTTP, nessun dato (i chiamanti usano il testo generico)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(notJson(504))));
    const res = await listGroups();
    expect(res).toEqual({ ok: false, status: 504, data: null });
    expect(errorMessage(res)).toBe(i18n.t('groups.error_generic'));
  });

  it('una risposta riuscita', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: true, groups: [] }))));
    expect(await listGroups()).toEqual({ ok: true, status: 200, data: { success: true, groups: [] } });
  });
});
