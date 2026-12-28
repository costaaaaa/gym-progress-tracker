// Dialog «Modifica data»: l'avviso su Salute compare solo per gli allenamenti che il telefono ha scritto in Salute.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import EditWorkoutDateDialog from './EditWorkoutDateDialog';
import { json } from '../test/dom';
import { setBrowserTimeZone } from '../test/timeZone';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked, DISMISS_GESTURES } from '../test/closeX';

const AVVISO = 'Nell\'app Salute del telefono la data si aggiorna alla prossima apertura di LiftIndex.';
const workout = { id: 7, date: '2026-10-18 02:00:00' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 20, 12, 0));
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: true }))));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const apri = (w) => render(<EditWorkoutDateDialog open onClose={() => {}} workout={w} onUpdateSuccess={() => {}} />);

describe('avviso su Salute', () => {
  it('compare se l\'allenamento è in Salute', () => {
    apri({ ...workout, health_written: true });
    expect(screen.getByText(AVVISO)).toBeTruthy();
  });

  it('non compare se l\'allenamento non è in Salute', () => {
    apri({ ...workout, health_written: false });
    expect(screen.queryByText(AVVISO)).toBeNull();
  });

  it('non compare se il server non manda il campo', () => {
    apri(workout);
    expect(screen.queryByText(AVVISO)).toBeNull();
  });
});

describe('spostamento della data', () => {
  const sposta = async (onUpdateSuccess, risposta) => {
    vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(JSON.parse(init?.body ?? '{}').preview ? json({ success: true }) : risposta)));
    render(<EditWorkoutDateDialog open onClose={() => {}} workout={workout} onUpdateSuccess={onUpdateSuccess} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
  };

  it('a salvataggio riuscito passa giorno e ora scritti nella risposta, istante e fuso (non l\'ISO convertito)', async () => {
    const onUpdateSuccess = vi.fn();
    await sposta(onUpdateSuccess, json({
      success: true, new_date: '2026-10-19T02:00:00-04:00', started_at: '2026-10-19T02:00:00-04:00', time_zone: 'America/New_York',
    }));
    await waitFor(() => expect(onUpdateSuccess).toHaveBeenCalled());
    expect(onUpdateSuccess).toHaveBeenCalledWith(7, {
      date: '2026-10-19 02:00:00', started_at: '2026-10-19T02:00:00-04:00', time_zone: 'America/New_York',
    });
  });

  it('una data nel futuro rifiutata dal server mostra un messaggio chiaro', async () => {
    const onUpdateSuccess = vi.fn();
    await sposta(onUpdateSuccess, json({ success: false, code: 'future_date' }, 400));
    expect(await screen.findByText('La data dell\'allenamento non può essere nel futuro')).toBeTruthy();
    expect(onUpdateSuccess).not.toHaveBeenCalled();
  });
});

describe('errore della richiesta di spostamento', () => {
  it('con la rete assente: il testo tradotto, non quello del browser', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    render(<EditWorkoutDateDialog open onClose={() => {}} workout={workout} onUpdateSuccess={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Connessione non riuscita. Riprova.')).toBeTruthy();
    expect(screen.queryByText('Failed to fetch')).toBeNull();
  });
});

describe('giorno futuro nel fuso dell\'allenamento', () => {
  // Roma: 29 ottobre 03:00. A New York è ancora il 28 alle 22:00.
  const nyWorkout = { id: 7, date: '2026-10-28 21:00:00', time_zone: 'America/New_York', started_at: '2026-10-28T21:00:00-04:00' };
  const scegliOggi = async (w) => {
    setBrowserTimeZone('Europe/Rome');
    vi.setSystemTime(new Date('2026-10-29T02:00:00Z'));
    vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(JSON.parse(init?.body ?? '{}').preview ? json({ success: true }) : json({ success: false, code: 'future_date' }, 400))));
    render(<EditWorkoutDateDialog open onClose={() => {}} workout={w} onUpdateSuccess={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-29' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
  };

  it('allenamento in un altro fuso: dice che laggiù quel giorno non è ancora arrivato', async () => {
    await scegliOggi(nyWorkout);
    expect(await screen.findByText('A New York non è ancora il 29 ottobre: scegli un giorno precedente')).toBeTruthy();
  });

  it('allenamento nel fuso del dispositivo: resta il messaggio di prima', async () => {
    await scegliOggi({ ...nyWorkout, time_zone: 'Europe/Rome', started_at: '2026-10-28T21:00:00+01:00' });
    expect(await screen.findByText('La data dell\'allenamento non può essere nel futuro')).toBeTruthy();
  });

  it('allenamento senza fuso (backend vecchio): resta il messaggio di prima', async () => {
    await scegliOggi({ id: 7, date: '2026-10-28 21:00:00' });
    expect(await screen.findByText('La data dell\'allenamento non può essere nel futuro')).toBeTruthy();
  });
});

describe('traguardi di forza nell\'anteprima, nell\'unità dell\'utente', () => {
  const mostra = async (weightUnit) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({
      success: true, xp_delta: 0, streak_before: 1, streak_after: 1, achievements_unlocked: ['strength_100'], achievements_removed: [],
    }))));
    render(<EditWorkoutDateDialog open onClose={() => {}} workout={workout} onUpdateSuccess={() => {}} weightUnit={weightUnit} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
  };

  it('in kg la soglia è quella di sempre', async () => {
    await mostra('kg');
    expect(await screen.findByText(/100 kg in un esercizio/)).toBeTruthy();
  });

  it('in lb la soglia è convertita', async () => {
    await mostra('lb');
    expect(await screen.findByText(/220 lb in un esercizio/)).toBeTruthy();
  });
});

describe('modulo Livelli non attivo', () => {
  const anteprima = async (showLevels) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({
      success: true, xp_delta: 40, streak_before: 1, streak_after: 2, achievements_unlocked: ['strength_100'], achievements_removed: [],
    }))));
    render(<EditWorkoutDateDialog open onClose={() => {}} workout={workout} onUpdateSuccess={() => {}} showLevels={showLevels} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
  };

  it('attivo: punti, streak e traguardo nell\'anteprima', async () => {
    await anteprima(true);
    expect(await screen.findByText('Guadagnerai 40 XP.')).toBeTruthy();
    expect(screen.getByText(/Lo streak passa da 1 a 2/)).toBeTruthy();
    expect(screen.getByText(/100 kg in un esercizio/)).toBeTruthy();
  });

  it('non attivo: nessuna di queste righe', async () => {
    await anteprima(false);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(/XP/)).toBeNull();
    expect(screen.queryByText(/streak/i)).toBeNull();
    expect(screen.queryByText(/100 kg in un esercizio/)).toBeNull();
  });
});

// Anteprima chiesta e non arrivata: richiesta caduta, risposta non riuscita, corpo che non si legge, risposta senza `success`.
// Con Livelli attivo una riga lo dice; una richiesta annullata (data cambiata, finestra chiusa) non è un fallimento; la conferma resta attiva.
describe('anteprima non arrivata', () => {
  const FAILED = 'Non è stato possibile calcolare l\'effetto su XP e streak.';
  const finestra = (props) => (
    <ThemeModeProvider>
      <EditWorkoutDateDialog open onClose={() => {}} workout={workout} onUpdateSuccess={() => {}} {...props} />
    </ThemeModeProvider>
  );
  const scegli = (value) => fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value } });
  const anteprime = () => fetch.mock.calls.filter(([, init]) => JSON.parse(init?.body ?? '{}').preview);
  const brokenBody = () => ({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('Unexpected token')) });
  // fetch che risponde a comando; al segnale annullato la richiesta cade con AbortError come quella vera
  const trattenuta = () => {
    const richieste = [];
    vi.stubGlobal('fetch', vi.fn((url, init) => new Promise((resolve, reject) => {
      richieste.push({ resolve, signal: init.signal });
      init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));
    return richieste;
  };

  it.each([
    ['richiesta caduta', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['risposta non riuscita', () => Promise.resolve(json({ success: false }, 500))],
    ['corpo che non si legge', () => Promise.resolve(brokenBody())],
    ['risposta senza success', () => Promise.resolve(json({ message: 'Errore' }))],
    ['risposta con success falso', () => Promise.resolve(json({ success: false }))],
  ])('%s: la riga del fallimento, con Livelli attivo', async (_name, reply) => {
    vi.stubGlobal('fetch', vi.fn(reply));
    render(finestra());
    scegli('2026-10-19');
    expect(await screen.findByText(FAILED)).toBeTruthy();
  });

  it('con Livelli spento nessuna riga', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    render(finestra({ showLevels: false }));
    scegli('2026-10-19');
    await waitFor(() => expect(anteprime()).toHaveLength(1));
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('finché la richiesta è in corso nessuna riga', async () => {
    const richieste = trattenuta();
    render(finestra());
    scegli('2026-10-19');
    await waitFor(() => expect(richieste).toHaveLength(1));
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it.each([
    ['data uguale all\'originale', '2026-10-18'],
    ['data oltre i 30 giorni', '2026-09-01'],
    ['data nel futuro', '2026-10-25'],
  ])('%s: l\'anteprima non si chiede e non c\'è nessuna riga', async (_name, value) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    render(finestra());
    scegli(value);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('richiesta annullata dal cambio di data (cade con AbortError): nessuna riga', async () => {
    const richieste = trattenuta();
    render(finestra());
    scegli('2026-10-19');
    await waitFor(() => expect(richieste).toHaveLength(1));
    scegli('2026-10-18');
    await act(async () => {});
    expect(richieste[0].signal.aborted).toBe(true);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 400)); });
    expect(richieste).toHaveLength(1);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('richiesta annullata dal cambio di data e risposta non riuscita arrivata dopo: nessuna riga', async () => {
    const richieste = trattenuta();
    render(finestra());
    scegli('2026-10-19');
    await waitFor(() => expect(richieste).toHaveLength(1));
    scegli('2026-10-18');
    await act(async () => {});
    await act(async () => { richieste[0].resolve(json({ success: false }, 500)); });
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('richiesta annullata dalla chiusura della finestra e risposta non riuscita arrivata dopo: nessuna riga', async () => {
    const richieste = trattenuta();
    const view = render(finestra());
    scegli('2026-10-19');
    await waitFor(() => expect(richieste).toHaveLength(1));
    view.rerender(finestra({ open: false }));
    await act(async () => {});
    expect(richieste[0].signal.aborted).toBe(true);
    await act(async () => { richieste[0].resolve(json({ success: false }, 500)); });
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('cambiata la data dopo un fallimento la riga non c\'è finché non arriva l\'esito nuovo', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: false }, 500))));
    render(finestra());
    scegli('2026-10-19');
    await screen.findByText(FAILED);
    const richieste = trattenuta();
    scegli('2026-10-17');
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
    await waitFor(() => expect(richieste).toHaveLength(1));
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('la conferma resta attiva e salva', async () => {
    const onUpdateSuccess = vi.fn();
    vi.stubGlobal('fetch', vi.fn((url, init) => (JSON.parse(init?.body ?? '{}').preview
      ? Promise.resolve(json({ success: false }, 500))
      : Promise.resolve(json({ success: true, new_date: '2026-10-19T02:00:00+00:00', started_at: '2026-10-19T02:00:00+00:00', time_zone: 'UTC' })))));
    render(finestra({ onUpdateSuccess }));
    scegli('2026-10-19');
    await screen.findByText(FAILED);
    const salva = screen.getByRole('button', { name: 'Salva' });
    expect(salva.disabled).toBe(false);
    fireEvent.click(salva);
    await waitFor(() => expect(onUpdateSuccess).toHaveBeenCalled());
  });
});

describe('testo normale nella finestra', () => {
  it('la nota su Salute e il messaggio d\'errore sono a 16 px come il resto', async () => {
    vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(JSON.parse(init?.body ?? '{}').preview ? json({ success: true }) : json({ success: false }, 400))));
    render(<ThemeModeProvider><EditWorkoutDateDialog open onClose={() => {}} workout={{ ...workout, health_written: true }} onUpdateSuccess={() => {}} /></ThemeModeProvider>);
    expect(getComputedStyle(screen.getByText(AVVISO)).fontSize).toBe('16px');
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    const errore = await screen.findByText('Errore durante l\'aggiornamento della data');
    expect(getComputedStyle(errore).fontSize).toBe('16px');
  });
});

describe('chiusura con la X', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Salva» restano in fondo', () => {
    apri(workout);
    expectXInHeader(screen.getByRole('dialog'), ['Annulla', 'Salva']);
  });

  it('la X chiude come «Annulla»', () => {
    const onClose = vi.fn();
    render(<EditWorkoutDateDialog open onClose={onClose} workout={workout} onUpdateSuccess={() => {}} />);
    expectXActsLikeCancel(screen.getByRole('dialog'), 'Annulla', onClose);
  });

  it('con il salvataggio in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    const onClose = vi.fn();
    vi.stubGlobal('fetch', vi.fn((url, init) => (JSON.parse(init?.body ?? '{}').preview ? Promise.resolve(json({ success: true })) : new Promise(() => {}))));
    render(<EditWorkoutDateDialog open onClose={onClose} workout={workout} onUpdateSuccess={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByRole('button', { name: 'Aggiornamento...' });
    expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true);
    expectXBlocked(screen.getByRole('dialog'), onClose);
  });

  // Il salvataggio finisce con un errore: la finestra resta aperta e `onClose` non è partito da sé
  it.each(DISMISS_GESTURES)('con il salvataggio in corso %s non chiude; a salvataggio finito chiude di nuovo', async (_name, dismiss) => {
    const onClose = vi.fn();
    let answer;
    vi.stubGlobal('fetch', vi.fn((url, init) => (JSON.parse(init?.body ?? '{}').preview
      ? Promise.resolve(json({ success: true }))
      : new Promise((resolve) => { answer = () => resolve(json({ success: false }, 400)); }))));
    render(<EditWorkoutDateDialog open onClose={onClose} workout={workout} onUpdateSuccess={() => {}} />);
    fireEvent.change(screen.getByLabelText('Nuova data'), { target: { value: '2026-10-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await screen.findByRole('button', { name: 'Aggiornamento...' });
    dismiss(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { answer(); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false));
    expect(onClose).not.toHaveBeenCalled();
    dismiss(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
