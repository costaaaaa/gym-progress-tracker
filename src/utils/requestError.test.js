// Il testo da mostrare quando una richiesta al server fallisce senza una risposta del server.
import { describe, it, expect } from 'vitest';
import { requestErrorText } from './requestError';

const t = (key) => `[${key}]`;

describe('requestErrorText', () => {
  it('rete assente: fetch rigetta con un TypeError, testo tradotto della rete', () => {
    expect(requestErrorText(new TypeError('Failed to fetch'), t, 'riserva')).toBe('[common.error_network]');
  });

  it('risposta che non è JSON: SyntaxError da response.json(), testo tradotto del server', () => {
    expect(requestErrorText(new SyntaxError('Unexpected token < in JSON at position 0'), t, 'riserva')).toBe('[common.error_server]');
  });

  it.each(['AbortError', 'TimeoutError'])('richiesta interrotta (%s): testo tradotto del server', (name) => {
    expect(requestErrorText(new DOMException('interrotta', name), t, 'riserva')).toBe('[common.error_server]');
  });

  it('un Error con name AbortError (non un DOMException) vale lo stesso', () => {
    const error = new Error('interrotta');
    error.name = 'AbortError';
    expect(requestErrorText(error, t, 'riserva')).toBe('[common.error_server]');
  });

  it('messaggio del server: resta quello', () => {
    expect(requestErrorText(new Error('Password attuale errata'), t, 'riserva')).toBe('Password attuale errata');
  });

  it('errore senza messaggio: il testo di riserva', () => {
    expect(requestErrorText(new Error(''), t, 'riserva')).toBe('riserva');
  });

  it('errore senza messaggio e senza riserva: stringa vuota, come oggi', () => {
    expect(requestErrorText(new Error(''), t)).toBe('');
  });

  it('un valore che non è un Error non fa lanciare e usa la riserva', () => {
    expect(requestErrorText(undefined, t, 'riserva')).toBe('riserva');
    expect(requestErrorText('boom', t, 'riserva')).toBe('riserva');
  });
});
