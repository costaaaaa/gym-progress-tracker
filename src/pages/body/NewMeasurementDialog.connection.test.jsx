// Salvare una misura (useBodyStats + «Aggiungi misurazioni»): il testo dell'errore dice che cosa è successo davvero: rete assente,
// il server che non risponde (tempo scaduto o risposta illeggibile), un rifiuto con messaggio. Si legge dentro la finestra (regione
// `alert`), non nella notifica della pagina: `onNotify` non parte. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import NewMeasurementDialog from './NewMeasurementDialog';
import useBodyStats from './useBodyStats';
import { json, notJson, expectErrorInside } from '../../test/dom';

const SERVER = 'Il server non risponde. Riprova tra poco.';
const onNotify = vi.fn();
let create;

const Page = () => {
  const { save } = useBodyStats();
  return <ThemeModeProvider><NewMeasurementDialog open onClose={() => {}} save={save} onNotify={onNotify} weightUnit="kg" /></ThemeModeProvider>;
};
const saveWeight = async () => {
  render(<Page />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText(/^Peso/), { target: { value: '80' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
  await act(async () => {});
};

beforeEach(() => {
  onNotify.mockClear();
  localStorage.setItem('themeMode', 'light');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn((url) => (String(url).endsWith('user_stats/create.php') ? create() : Promise.resolve(json({ records: [] })))));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear(); });

describe('salvare una misura: l\'errore', () => {
  it('rete assente: il testo di connessione di sempre', async () => {
    create = () => Promise.reject(new TypeError('Failed to fetch'));
    await saveWeight();
    await expectErrorInside('Errore di connessione');
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('nessuna risposta in 30 secondi (TimeoutError): «Il server non risponde»', async () => {
    create = () => Promise.reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
    await saveWeight();
    await expectErrorInside(SERVER);
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('richiesta interrotta (AbortError): «Il server non risponde»', async () => {
    create = () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await saveWeight();
    await expectErrorInside(SERVER);
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('risposta illeggibile (504 in HTML): «Il server non risponde»', async () => {
    create = () => Promise.resolve(notJson(504));
    await saveWeight();
    await expectErrorInside(SERVER);
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('un rifiuto del server con messaggio: quel messaggio, come prima', async () => {
    create = () => Promise.resolve(json({ message: 'Misura già presente per questa data' }, 409));
    await saveWeight();
    await expectErrorInside('Misura già presente per questa data');
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('un rifiuto del server senza messaggio: «Errore nel salvataggio», come prima', async () => {
    create = () => Promise.resolve(json({}, 500));
    await saveWeight();
    await expectErrorInside('Errore nel salvataggio');
    expect(onNotify).not.toHaveBeenCalled();
  });
});
