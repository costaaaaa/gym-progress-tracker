// Dialog «Modifica data»: l'avviso su Salute compare solo per gli allenamenti che il telefono ha scritto in Salute.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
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
