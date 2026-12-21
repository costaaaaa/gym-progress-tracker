// Regola del tempo massimo: quali richieste verso il nostro backend hanno i 30 secondi e quali restano senza limite.
import { describe, it, expect } from 'vitest';
import { requestTimeoutMs, REQUEST_TIMEOUT_MS } from './requestTimeout';

const at = (path) => new URL(path, window.location.origin);
const api = (path) => at(`/backend/${path}`);

describe('requestTimeoutMs', () => {
  it('il tempo massimo è di 30 secondi', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(30000);
  });

  it.each([
    ['lettura senza metodo', 'api/workout/read_plans.php', undefined],
    ['lettura con GET', 'api/user/read.php', { method: 'GET' }],
    ['lettura con la query', 'api/groups/read.php?group_id=3&board=week', { method: 'GET' }],
    ['GET in minuscolo', 'api/workout_stats/read.php', { method: 'get' }],
  ])('%s: 30 secondi', (_name, path, init) => {
    expect(requestTimeoutMs(api(path), api(path).href, init)).toBe(30000);
  });

  it('l\'esportazione dei dati resta senza limite', () => {
    expect(requestTimeoutMs(api('api/user/export.php'), '/backend/api/user/export.php', { method: 'GET' })).toBeNull();
  });

  it.each([
    'api/workout/record_workout.php',
    'api/user_stats/create.php',
    'api/user/update_settings.php',
    'api/workout_history/update_set.php',
  ])('scrittura che si può ripetere (%s): 30 secondi, anche col metodo in minuscolo', (path) => {
    expect(requestTimeoutMs(api(path), api(path).href, { method: 'POST' })).toBe(30000);
    expect(requestTimeoutMs(api(path), api(path).href, { method: 'post' })).toBe(30000);
  });

  it.each([
    ['cambio password', 'api/user/change_password.php'],
    ['eliminazione dell\'account', 'api/user/delete.php'],
    ['nuova scheda', 'api/workout/create_plan.php'],
    ['giorni della nuova scheda', 'api/workout/create_days.php'],
    ['nuovo gruppo', 'api/groups/create.php'],
    ['registrazione', 'api/user/register.php'],
    ['cancellazione di una misura', 'api/user_stats/delete.php'],
    ['una scrittura qualunque', 'api/workout/update_plan.php'],
  ])('%s: nessun limite', (_name, path) => {
    expect(requestTimeoutMs(api(path), api(path).href, { method: 'POST' })).toBeNull();
  });

  it('una scrittura in elenco con un metodo che non è la scrittura prevista non guadagna il limite per il percorso', () => {
    expect(requestTimeoutMs(api('api/user/update_settings.php'), '/backend/api/user/update_settings.php', { method: 'DELETE' })).toBeNull();
  });

  it('un GET verso un percorso di scrittura in elenco è comunque una lettura: 30 secondi', () => {
    expect(requestTimeoutMs(api('api/user/update_settings.php'), '/backend/api/user/update_settings.php', {})).toBe(30000);
  });

  it('la chat e ogni altro percorso che non è sotto /backend/ restano senza limite', () => {
    expect(requestTimeoutMs(at('/backend/chat.php'), '/backend/chat.php', { method: 'POST' })).toBeNull();
    expect(requestTimeoutMs(at('/api/qualcosa'), '/api/qualcosa', { method: 'GET' })).toBeNull();
  });

  it('un indirizzo di un altro sito resta senza limite, anche se il percorso somiglia al nostro', () => {
    const target = new URL('https://altro.example/backend/api/workout/read_plans.php');
    expect(requestTimeoutMs(target, target.href, { method: 'GET' })).toBeNull();
  });

  it('una richiesta che arriva già con un suo signal resta com\'era', () => {
    const { signal } = new AbortController();
    expect(requestTimeoutMs(api('api/workout/read_plans.php'), '/backend/api/workout/read_plans.php', { signal })).toBeNull();
    expect(requestTimeoutMs(api('api/user/update_settings.php'), '/backend/api/user/update_settings.php', { method: 'POST', signal })).toBeNull();
  });

  it('un Request come primo argomento: metodo e percorso si leggono dal Request', () => {
    const read = new Request(api('api/workout/read_plans.php'));
    const write = new Request(api('api/user_stats/create.php'), { method: 'POST', body: '{}' });
    const other = new Request(api('api/user/delete.php'), { method: 'POST', body: '{}' });
    expect(requestTimeoutMs(api('api/workout/read_plans.php'), read, undefined)).toBe(30000);
    expect(requestTimeoutMs(api('api/user_stats/create.php'), write, undefined)).toBe(30000);
    expect(requestTimeoutMs(api('api/user/delete.php'), other, undefined)).toBeNull();
  });

  it('un Request ha sempre un suo signal, anche se chi l\'ha creato non ne ha passato uno: non conta, vale quello di init', () => {
    const { signal } = new AbortController();
    const own = new Request(api('api/workout/read_plans.php'), { signal });
    expect(requestTimeoutMs(api('api/workout/read_plans.php'), own, undefined)).toBe(30000);
  });

  it('il metodo di init vince su quello del Request', () => {
    const read = new Request(api('api/user/delete.php'));
    expect(requestTimeoutMs(api('api/user/delete.php'), read, { method: 'POST' })).toBeNull();
  });
});
