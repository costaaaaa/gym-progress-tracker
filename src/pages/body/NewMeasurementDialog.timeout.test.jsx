// Salvare una misura (user_stats/create.php è tra le scritture ripetibili, quindi ha il tempo massimo): un salvataggio che non riceve
// risposta si interrompe a 30 secondi, l'errore dentro la finestra dice che il server non risponde (la notifica della pagina non parte),
// la finestra resta aperta con il valore e si può salvare di nuovo
// (intercettatore vero di AuthProvider, fetch finto sotto, timer finti).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import NewMeasurementDialog from './NewMeasurementDialog';
import useBodyStats from './useBodyStats';
import { json } from '../../test/dom';
import { hang, AfterProvider, advance } from '../../test/hangingFetch';

const original = window.fetch;
const SERVER = 'Il server non risponde. Riprova tra poco.';
const onNotify = vi.fn();
const onClose = vi.fn();

let saves; // i signal di ogni salvataggio
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('themeMode', 'light');
  localStorage.setItem('isLoggedIn', 'true');
  onNotify.mockClear();
  onClose.mockClear();
  saves = [];
  window.fetch = vi.fn((url, init) => {
    if (String(url).includes('user_stats/create.php')) {
      saves.push(init?.signal);
      return hang(init?.signal);
    }
    return Promise.resolve(json({ success: true, records: [] }));
  });
});
afterEach(() => {
  // Prima lo smontaggio: AuthProvider rimette la fetch che aveva trovato, poi qui torna quella vera
  cleanup();
  vi.useRealTimers();
  window.fetch = original;
  localStorage.clear();
  vi.restoreAllMocks();
});

const Page = () => {
  const { save } = useBodyStats();
  return <NewMeasurementDialog open onClose={onClose} save={save} onNotify={onNotify} weightUnit="kg" />;
};

describe('salvare una misura senza risposta', () => {
  it('a 30 secondi «Il server non risponde», la finestra resta aperta e si può riprovare', async () => {
    render(<ThemeModeProvider><AuthProvider><AfterProvider><Page /></AfterProvider></AuthProvider></ThemeModeProvider>);
    await advance(0);
    fireEvent.change(screen.getByLabelText(/^Peso/), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await advance(0);
    expect(saves).toHaveLength(1);

    await advance(29);
    expect(onNotify).not.toHaveBeenCalled();

    await advance(1);
    expect(saves[0].aborted).toBe(true);
    // Come expectErrorInside, ma senza waitFor: con i timer finti (di vitest) quello non si sblocca
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(SERVER);
    expect(screen.getAllByText(SERVER)).toHaveLength(1);
    expect(onNotify).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Peso/).value).toBe('80');

    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await advance(0);
    expect(saves).toHaveLength(2);
  });
});
