// «Aggiungi misurazioni»: la X «Chiudi» in testata vale «Annulla», i pulsanti in fondo restano. Con il salvataggio in corso i comandi
// sono bloccati (X, Esc, sfondo, «Annulla», «Salva») e un secondo tocco non manda un'altra richiesta. L'errore che non riguarda un
// campo si legge dentro la finestra (regione `alert` sempre presente), non nella notifica della pagina: `onNotify` riceve solo la riuscita.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import { expectXInHeader, expectXActsLikeCancel, expectXBlocked, itHoldsDismissWhileBusy, onCloseMockState } from '../../test/closeX';
import { expectErrorInside } from '../../test/dom';
import { dialogReflows } from '../../test/dialogWrap';
import NewMeasurementDialog from './NewMeasurementDialog';

const ui = (props = {}) => (
  <ThemeModeProvider>
    <NewMeasurementDialog open onClose={() => {}} save={() => {}} onNotify={() => {}} weightUnit="kg" {...props} />
  </ThemeModeProvider>
);
const show = (props) => render(ui(props));

const dialogEl = () => screen.getByRole('dialog');
const alertEl = () => within(dialogEl()).getByRole('alert');
const typeWeight = (value = '80') => fireEvent.change(screen.getByLabelText(/^Peso/), { target: { value } });
const clickSave = () => fireEvent.click(screen.getByRole('button', { name: /^Salva/ }));

// Un salvataggio che risponde quando lo decide il test: ogni chiamata a `save` aspetta il suo `settle(risultato)`
const controlledSave = () => {
  const settles = [];
  const save = vi.fn(() => new Promise((resolve) => { settles.push(resolve); }));
  return { save, settle: (result, index = settles.length - 1) => act(async () => { settles[index](result); }) };
};
const FAIL_CONNECTION = { ok: false, connection: true };

describe('NewMeasurementDialog', () => {
  it('la X «Chiudi» è in testata, «Annulla» e «Salva» restano in fondo', () => {
    show();
    expectXInHeader(dialogEl(), ['Annulla', 'Salva']);
  });

  it('la X chiude come «Annulla» e non salva', () => {
    const onClose = vi.fn();
    const save = vi.fn();
    show({ onClose, save });
    expectXActsLikeCancel(dialogEl(), 'Annulla', onClose);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('NewMeasurementDialog: con il salvataggio in corso', () => {
  const startSaving = async () => {
    const onClose = vi.fn();
    const onNotify = vi.fn();
    const request = controlledSave();
    show({ onClose, onNotify, save: request.save });
    typeWeight();
    clickSave();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { onClose, onNotify, ...request };
  };

  it('la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    const { onClose } = await startSaving();
    expectXBlocked(dialogEl(), onClose);
  });

  itHoldsDismissWhileBusy('con il salvataggio in corso', startSaving, ({ settle }) => settle(FAIL_CONNECTION), onCloseMockState);

  it('«Salva» è spento e dice «Salvataggio...» con la rotellina; i campi restano scrivibili', async () => {
    await startSaving();
    const save = screen.getByRole('button', { name: 'Salvataggio...' });
    expect(save.disabled).toBe(true);
    expect(save.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
    const weight = screen.getByLabelText(/^Peso/);
    expect(weight.disabled).toBe(false);
    typeWeight('81');
    expect(weight.value).toBe('81');
  });

  // Senza aspettare che il pulsante si spenga: è proprio il secondo tocco, subito dopo il primo, che non deve partire
  it('due tocchi su «Salva» mandano una sola richiesta', () => {
    const { save } = controlledSave();
    show({ save });
    typeWeight();
    clickSave();
    clickSave();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('caduta la richiesta i comandi si riaccendono e l\'errore è dentro la finestra', async () => {
    const { onClose, onNotify, settle } = await startSaving();
    await settle(FAIL_CONNECTION);
    await expectErrorInside('Errore di connessione');
    expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Salva' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('riuscita: la finestra si chiude e la riuscita esce nella notifica, come prima', async () => {
    const { onClose, onNotify, settle } = await startSaving();
    await settle({ ok: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotify).toHaveBeenCalledTimes(1);
    expect(onNotify).toHaveBeenCalledWith('Statistiche salvate con successo', 'success');
    expect(alertEl().textContent).toBe('');
  });

  it('un valore che la validazione rifiuta non accende lo stato: nessuna richiesta, comandi liberi', () => {
    const save = vi.fn();
    show({ save });
    typeWeight('9999');
    clickSave();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Salva' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
  });
});

describe('NewMeasurementDialog: l\'errore dentro la finestra', () => {
  it('senza errore la regione c\'è ed è vuota', () => {
    show();
    expect(alertEl().textContent).toBe('');
  });

  // Il testo di ognuno dei tre casi che non riguardano un campo; la notifica della pagina (onNotify) non parte
  it.each([
    ['rete assente', { ok: false, connection: true }, 'Errore di connessione'],
    ['richiesta partita ma senza risposta leggibile', { ok: false, error: Object.assign(new Error('timeout'), { name: 'TimeoutError' }) }, 'Il server non risponde. Riprova tra poco.'],
    ['rifiuto del server senza campo', { ok: false, message: 'Misura già presente per questa data' }, 'Misura già presente per questa data'],
    ['rifiuto del server senza campo né messaggio', { ok: false }, 'Errore nel salvataggio'],
  ])('%s: il testo è nella regione, la finestra resta aperta con i valori, la notifica no', async (_name, result, text) => {
    const onNotify = vi.fn();
    const onClose = vi.fn();
    show({ onNotify, onClose, save: vi.fn(() => Promise.resolve(result)) });
    typeWeight();
    clickSave();
    await expectErrorInside(text);
    expect(screen.getByLabelText(/^Peso/).value).toBe('80');
    expect(onClose).not.toHaveBeenCalled();
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('secondo invio: la regione si svuota quando parte e torna piena se cade di nuovo', async () => {
    const request = controlledSave();
    show({ save: request.save });
    typeWeight();
    clickSave();
    await request.settle(FAIL_CONNECTION);
    await expectErrorInside('Errore di connessione');

    clickSave();
    expect(alertEl().textContent).toBe('');
    await request.settle(FAIL_CONNECTION);
    await expectErrorInside('Errore di connessione');
  });

  it('secondo invio riuscito: la finestra si chiude e la riuscita esce nella notifica', async () => {
    const onClose = vi.fn();
    const onNotify = vi.fn();
    const request = controlledSave();
    show({ save: request.save, onClose, onNotify });
    typeWeight();
    clickSave();
    await request.settle(FAIL_CONNECTION);
    await expectErrorInside('Errore di connessione');

    clickSave();
    await request.settle({ ok: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNotify).toHaveBeenCalledTimes(1);
    expect(onNotify).toHaveBeenCalledWith('Statistiche salvate con successo', 'success');
    expect(alertEl().textContent).toBe('');
  });

  it('chiusa dopo un errore e riaperta: l\'errore vecchio non c\'è più', async () => {
    const props = { save: vi.fn(() => Promise.resolve(FAIL_CONNECTION)) };
    const { rerender } = show(props);
    typeWeight();
    clickSave();
    await expectErrorInside('Errore di connessione');

    rerender(ui({ ...props, open: false }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    rerender(ui({ ...props, open: true }));
    expect(alertEl().textContent).toBe('');
  });

  it('l\'errore si svuota anche se il nuovo invio si ferma alla validazione dei campi', async () => {
    const save = vi.fn(() => Promise.resolve(FAIL_CONNECTION));
    show({ save });
    typeWeight();
    clickSave();
    await expectErrorInside('Errore di connessione');

    typeWeight('9999');
    clickSave();
    expect(alertEl().textContent).toBe('');
    expect(screen.getByText(/^Il valore deve essere tra 0 e/)).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
  });

  // jsdom non fa il layout: si controlla che la regione stia nella finestra che spezza le parole e porta i pulsanti a capo (come i
  // pulsanti, con «Salvataggio...» più lungo di «Salva»); la misura vera a 320 px e 200% è in browser
  it('un errore lungo sta dentro la finestra che spezza il testo e porta i pulsanti a capo', async () => {
    show({ save: vi.fn(() => Promise.resolve({ ok: false, message: 'Errore'.repeat(30) })) });
    typeWeight();
    clickSave();
    await expectErrorInside('Errore'.repeat(30));
    expect(dialogReflows({ grown: true })).toBe(true);
  });

  it('l\'errore di un campo, anche dal server, resta sotto il campo e la regione resta vuota', async () => {
    const onNotify = vi.fn();
    show({ onNotify, save: vi.fn(() => Promise.resolve({ ok: false, field: 'weight', max: 500, message: 'troppo' })) });
    typeWeight();
    clickSave();
    await waitFor(() => expect(screen.getByText(/^Il valore deve essere tra 0 e/)).toBeTruthy());
    expect(alertEl().textContent).toBe('');
    expect(onNotify).not.toHaveBeenCalled();
  });
});
