// Le finestre della pagina Account con una scelta («Cambia password», «Revocare il consenso?»): la X «Chiudi» in testata vale
// «Annulla», è bloccata mentre una richiesta in corso spegne «Annulla», e i pulsanti in fondo restano.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXBlocked, itHoldsDismissWhileBusy, inPageDialogState, closeX } from '../../test/closeX';
import PasswordCard from './PasswordCard';
import ConsentCard from './ConsentCard';

// La richiesta di revoca la comanda il test: resta in sospeso finché `endRevoke` non la fa fallire
let endRevoke;
vi.mock('../../utils/consent', () => ({
  getConsents: () => Promise.resolve({ health_data: { granted: true, version: '2026-11' } }),
  setConsent: () => new Promise((_resolve, reject) => { endRevoke = () => reject(new Error('Revoca non riuscita')); }),
}));

const noop = () => {};
const show = (element) => render(<ThemeModeProvider>{element}</ThemeModeProvider>);
const dialogEl = () => screen.getByRole('dialog');
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

afterEach(() => vi.unstubAllGlobals());

describe('Cambia password', () => {
  const open = () => {
    show(<PasswordCard account={{ password_changed_at: null }} notify={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cambia password' }));
  };

  it('la X «Chiudi» è in testata, il titolo resta il nome della finestra e i pulsanti in fondo restano', () => {
    open();
    expectXInHeader(dialogEl(), ['Annulla', 'Salva']);
    expect(screen.getByRole('dialog', { name: 'Cambia password' })).toBeTruthy();
  });

  it('«Annulla» chiude la finestra', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await gone();
  });

  it('la X chiude la finestra', async () => {
    open();
    fireEvent.click(closeX(dialogEl()));
    await gone();
  });

  // Salva con una richiesta che non risponde; `end()` la fa rispondere con un errore (la finestra resta aperta)
  const startSaving = async () => {
    let end;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
      end = () => resolve({ ok: false, status: 400, json: async () => ({ success: false, message: 'Password attuale errata.' }) });
    })));
    open();
    fireEvent.change(screen.getByLabelText(/^Password attuale/), { target: { value: 'Vecchia!2026' } });
    fireEvent.change(screen.getByLabelText(/^Nuova password/), { target: { value: 'Segreta!2027' } });
    fireEvent.change(screen.getByLabelText(/^Conferma nuova password/), { target: { value: 'Segreta!2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { end: () => act(async () => { end(); }) };
  };

  it('con il salvataggio in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    await startSaving();
    expectXBlocked(dialogEl());
  });

  itHoldsDismissWhileBusy('con il salvataggio in corso', startSaving, ({ end }) => end(), inPageDialogState);
});

describe('Revocare il consenso?', () => {
  const open = async () => {
    show(<ConsentCard username="mario" notify={noop} />);
    const toggle = screen.getByRole('checkbox');
    await waitFor(() => expect(toggle.disabled).toBe(false));
    fireEvent.click(toggle);
  };

  it('la X «Chiudi» è in testata, il titolo resta il nome della finestra e i pulsanti in fondo restano', async () => {
    await open();
    expectXInHeader(dialogEl(), ['Annulla', 'Revoca e cancella le misure']);
    expect(screen.getByRole('dialog', { name: 'Revocare il consenso?' })).toBeTruthy();
  });

  // Stesso effetto dopo la X e dopo «Annulla»: la finestra si chiude, il consenso non è toccato (interruttore ancora acceso)
  it.each([['la X', () => closeX(dialogEl())], ['«Annulla»', () => screen.getByRole('button', { name: 'Annulla' })]])(
    'chiusa con %s la finestra si chiude e il consenso resta dato',
    async (_name, control) => {
      await open();
      fireEvent.click(control());
      await gone();
      expect(screen.getByRole('checkbox').checked).toBe(true);
    },
  );

  // Revoca con una richiesta che non risponde; `end()` la fa fallire (la finestra resta aperta)
  const startRevoking = async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Revoca e cancella le misure' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { end: () => act(async () => { endRevoke(); }) };
  };

  it('con la revoca in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    await startRevoking();
    expectXBlocked(dialogEl());
  });

  itHoldsDismissWhileBusy('con la revoca in corso', startRevoking, ({ end }) => end(), inPageDialogState);

  // «Scarica prima i miei dati» con una richiesta che non risponde; `end()` la fa riuscire (l'esito sta dentro la finestra)
  describe('con lo scaricamento dei dati in corso', () => {
    afterEach(() => {
      delete URL.createObjectURL;
      delete URL.revokeObjectURL;
      vi.restoreAllMocks();
    });

    const startDownloading = async () => {
      let end;
      vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
        end = () => resolve({ ok: true, status: 200, json: async () => ({ success: true }) });
      })));
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      await open();
      fireEvent.click(screen.getByRole('button', { name: 'Scarica prima i miei dati' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
      return { end: () => act(async () => { end(); }) };
    };

    it('la X è aria-disabled e non chiude, «Annulla» e la conferma della revoca sono spenti', async () => {
      await startDownloading();
      expectXBlocked(dialogEl());
      expect(screen.getByRole('button', { name: 'Revoca e cancella le misure' }).disabled).toBe(true);
    });

    itHoldsDismissWhileBusy('con lo scaricamento in corso', startDownloading, ({ end }) => end(), inPageDialogState);

    it('a scaricamento finito l\'esito è dentro la finestra e i comandi si riaccendono', async () => {
      const { end } = await startDownloading();
      await end();
      expect(within(dialogEl()).getByRole('status').textContent).toBe('Download completato con successo');
      expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false);
      expect(screen.getByRole('button', { name: 'Revoca e cancella le misure' }).disabled).toBe(false);
    });
  });
});
