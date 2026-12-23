// Dopo un'operazione sull'email andata a buon fine (codice confermato, indirizzo cambiato o annullato) lo schermo
// segue la risposta del server, anche se la rilettura di user/read.php cade. All'accesso, se la prima rilettura cade,
// ce n'è una seconda dopo 5 secondi. Provider, schermata di blocco, riga dell'account e finestre sono quelli veri;
// la fetch è il confine.
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { format } from 'date-fns';
import { AuthProvider, useAuth } from './AuthContext';
import EmailBlockedScreen from '../components/EmailVerification/EmailBlockedScreen';
import EmailGate from '../components/EmailVerification/EmailGate';
import ChangeEmailDialog from '../components/EmailVerification/ChangeEmailDialog';
import EmailSettingBody from '../pages/account/EmailSettingBody';
import useEmailChangeCancel from '../pages/account/useEmailChangeCancel';
import useAccount from '../pages/account/useAccount';

const original = window.fetch;
let backend;
// Come risponde user/read.php: cambia da un test all'altro (e dentro lo stesso, quando la rilettura cade)
let readReply;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const readBody = (extra = {}) => ({
  success: true, id: 1, username: 'mario', email: 'mario@example.com', email_verified: true,
  email_verification: null, pending_email: null,
  tier: 'free', tier_until: null, tier_last_day: null, signup_code: null, ...extra,
});
const unverified = { email_verified: false, email_verification: { deadline: '2026-11-24T10:00:00Z', blocked: false, days_left: 5 } };
const blocked = { email_verified: false, email_verification: { deadline: '2026-11-17T10:00:00Z', blocked: true, days_left: 0 } };
const fetchFails = () => Promise.reject(new TypeError('Failed to fetch'));
// L'operazione risponde, ma la rilettura che la segue cade
const readFailsNow = () => { readReply = fetchFails; };
// Risposte delle operazioni sull'email, per indirizzo
let operations;

beforeEach(() => {
  operations = {};
  readReply = () => Promise.resolve(json(readBody()));
  backend = vi.fn((input) => {
    const url = String(input);
    const operation = Object.keys(operations).find((name) => url.includes(name));
    if (operation) return Promise.resolve(operations[operation]());
    if (url.includes('user/read.php')) return readReply();
    return Promise.resolve(json({ success: true }));
  });
  window.fetch = backend;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem('isLoggedIn', 'true');
});
afterEach(() => {
  window.fetch = original;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

// Al posto delle pagine: la schermata di blocco se l'app è bloccata, altrimenti la riga «Email» dell'account con la
// finestra «Cambia indirizzo», il livello e l'avviso di esito
const Page = ({ changeDialog = false }) => {
  const { emailState, openEmailDialog } = useAuth();
  const pendingCancel = useEmailChangeCancel();
  const [changeOpen, setChangeOpen] = useState(changeDialog);
  const { account, patchAccount } = useAccount(() => {});
  return (
    <>
      <EmailGate />
      <output data-testid="tier">{account ? `${account.tier}|${account.tier_last_day}` : ''}</output>
      <output data-testid="email-state">{JSON.stringify(emailState)}</output>
      <button onClick={() => patchAccount({ tier: 'pro', tier_last_day: null })}>livello pro</button>
      <button onClick={() => setChangeOpen(true)}>apri il cambio</button>
      <button onClick={openEmailDialog}>apri il codice</button>
      {emailState?.blocked ? (
        <EmailBlockedScreen />
      ) : (
        <>
          <p>App</p>
          <EmailSettingBody account={null} pendingCancel={pendingCancel} onEnterCode={() => {}} onChangeAddress={() => setChangeOpen(true)} />
          <ChangeEmailDialog open={changeOpen} onClose={() => setChangeOpen(false)} />
        </>
      )}
    </>
  );
};
const mountPage = async (state = {}, props = {}) => {
  readReply = () => Promise.resolve(json(readBody(state)));
  render(<MemoryRouter><AuthProvider><Page {...props} /></AuthProvider></MemoryRouter>);
  await waitFor(() => expect(screen.getByTestId('tier').textContent).not.toBe(''));
};
const BLOCKED_TITLE = 'Conferma la tua email per continuare';
const writeCode = (code = '123456') => {
  fireEvent.change(screen.getByLabelText(/^Codice di 6 cifre/), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Conferma' }));
};

const changeTo = async (address) => {
  fireEvent.change(screen.getByLabelText(/^Nuovo indirizzo email/), { target: { value: address } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cambia indirizzo' }));
};

describe('conferma del codice, la rilettura cade', () => {
  it('nella schermata di blocco: il blocco sparisce e la riga dell\'account dice «Confermata» con l\'indirizzo del server', async () => {
    await mountPage(blocked);
    expect(screen.getByRole('heading', { name: BLOCKED_TITLE })).toBeTruthy();
    operations['confirm_email.php'] = () => json({ success: true, message: 'Email confermata.', email_verified: true, email: 'mario@example.com' });
    readFailsNow();

    writeCode();

    await waitFor(() => expect(screen.queryByRole('heading', { name: BLOCKED_TITLE })).toBeNull());
    expect(screen.getByText('Confermata')).toBeTruthy();
    expect(screen.getByText('mario@example.com')).toBeTruthy();
    expect(screen.queryByText('Da confermare')).toBeNull();
  });

  it('account confermato con un cambio in attesa, codice dalla finestra di conferma: la riga mostra il nuovo indirizzo come confermato e l\'avviso dice che è cambiato', async () => {
    await mountPage({ pending_email: 'nuovo@example.com' });
    expect(screen.getByText('In attesa di conferma: nuovo@example.com')).toBeTruthy();
    operations['confirm_email.php'] = () => json({ success: true, message: 'Indirizzo email aggiornato.', email_verified: true, email: 'nuovo@example.com' });
    readFailsNow();
    fireEvent.click(screen.getByText('apri il codice'));
    await screen.findByRole('dialog', { name: 'Conferma la tua email' });

    writeCode();

    expect(await screen.findByText('Indirizzo email aggiornato: nuovo@example.com.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Conferma la tua email' })).toBeNull());
    expect(screen.getByText('Confermata')).toBeTruthy();
    expect(screen.getByText('nuovo@example.com')).toBeTruthy();
    expect(screen.queryByText('mario@example.com')).toBeNull();
    expect(screen.queryByText(/In attesa di conferma/)).toBeNull();
  });

  it('il livello della risposta non resta nello stato: una conferma successiva senza codice di registrazione non lo ricopia', async () => {
    await mountPage(blocked);
    operations['confirm_email.php'] = () => json({
      success: true, message: 'Email confermata. Plus attivo fino al 15 febbraio 2027.', email_verified: true, email: 'mario@example.com',
      signup_code: { status: 'applied', tier: 'plus', tier_last_day: '2027-02-15' },
    });
    readFailsNow();
    writeCode();
    await waitFor(() => expect(screen.getByTestId('tier').textContent).toBe('plus|2027-02-15'));
    // il livello cambia per un'altra strada
    fireEvent.click(screen.getByText('livello pro'));
    expect(screen.getByTestId('tier').textContent).toBe('pro|null');
    // cambio di indirizzo in attesa e conferma del cambio, senza codice di registrazione
    operations['change_email.php'] = () => json({ success: true, mode: 'pending', email: null, pending_email: 'nuovo@example.com' });
    fireEvent.click(screen.getByText('apri il cambio'));
    await changeTo('nuovo@example.com');
    await screen.findByText('In attesa di conferma: nuovo@example.com');
    operations['confirm_email.php'] = () => json({ success: true, message: 'Indirizzo email aggiornato.', email_verified: true, email: 'nuovo@example.com' });
    fireEvent.click(screen.getByText('apri il codice'));
    await screen.findByRole('dialog', { name: 'Conferma la tua email' });
    writeCode();

    await waitFor(() => expect(screen.queryByText(/In attesa di conferma/)).toBeNull());
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('tier').textContent).toBe('pro|null');
    expect(JSON.parse(screen.getByTestId('email-state').textContent)).not.toHaveProperty('tierAfterConfirm');
  });

  it('con un codice di registrazione applicato: il livello a schermo è quello della risposta e c\'è il messaggio del server', async () => {
    await mountPage(blocked);
    expect(screen.getByTestId('tier').textContent).toBe('free|null');
    const message = 'Email confermata. Plus attivo fino al 15 febbraio 2027.';
    operations['confirm_email.php'] = () => json({
      success: true, message, email_verified: true, email: 'mario@example.com',
      signup_code: { status: 'applied', tier: 'plus', tier_last_day: '2027-02-15' },
    });
    readFailsNow();

    writeCode();

    expect(await screen.findByText(message)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('tier').textContent).toBe('plus|2027-02-15'));
    expect(screen.getByText('Confermata')).toBeTruthy();
  });

  it('«già confermata» (409): lo stato diventa confermato e il blocco sparisce', async () => {
    await mountPage(blocked);
    operations['confirm_email.php'] = () => json({ success: false, code: 'email_already_verified', message: 'Già confermata' }, 409);
    readFailsNow();

    writeCode();

    await waitFor(() => expect(screen.queryByRole('heading', { name: BLOCKED_TITLE })).toBeNull());
    expect(screen.getByText('Confermata')).toBeTruthy();
    expect(screen.getByText('mario@example.com')).toBeTruthy();
  });
});

describe('cambio e annullamento dell\'indirizzo, la rilettura cade', () => {
  it('cambio «pending»: la riga mostra l\'indirizzo in attesa', async () => {
    await mountPage({}, { changeDialog: true });
    operations['change_email.php'] = () => json({ success: true, mode: 'pending', email: null, pending_email: 'nuovo@example.com' });
    readFailsNow();

    await changeTo('nuovo@example.com');

    expect(await screen.findByText('In attesa di conferma: nuovo@example.com')).toBeTruthy();
    expect(screen.getByText('mario@example.com')).toBeTruthy();
  });

  it('cambio «immediate»: la riga mostra il nuovo indirizzo, ancora da confermare', async () => {
    // Il promemoria del giorno è già stato mostrato: non apre la finestra del codice sopra «Cambia indirizzo»
    localStorage.setItem('lx_email_reminder_1', format(new Date(), 'yyyy-MM-dd'));
    await mountPage(unverified, { changeDialog: true });
    operations['change_email.php'] = () => json({ success: true, mode: 'immediate', email: 'nuovo@example.com', pending_email: null });
    readFailsNow();

    await changeTo('nuovo@example.com');

    await waitFor(() => expect(screen.getByText('nuovo@example.com')).toBeTruthy());
    expect(screen.queryByText('mario@example.com')).toBeNull();
    expect(screen.queryByText(/In attesa di conferma/)).toBeNull();
    expect(screen.getByText('Da confermare')).toBeTruthy();
  });

  it('annullamento: la riga dell\'indirizzo in attesa sparisce', async () => {
    await mountPage({ pending_email: 'nuovo@example.com' });
    expect(screen.getByText('In attesa di conferma: nuovo@example.com')).toBeTruthy();
    operations['cancel_email_change.php'] = () => json({ success: true, cancelled: true });
    readFailsNow();

    fireEvent.click(screen.getByRole('button', { name: 'Annulla il cambio di indirizzo' }));

    await waitFor(() => expect(screen.queryByText(/In attesa di conferma/)).toBeNull());
    expect(screen.getByText('Cambio di indirizzo annullato.')).toBeTruthy();
    expect(screen.getByText('mario@example.com')).toBeTruthy();
  });
});

// Il contesto da solo: la funzione che i tre chiamanti usano
const Probe = () => {
  const { emailState, refreshEmailState } = useAuth();
  return (
    <div>
      <output data-testid="state">{JSON.stringify(emailState)}</output>
      <button onClick={() => refreshEmailState()}>semplice</button>
      <button onClick={() => refreshEmailState('', { pendingEmail: null })}>annulla</button>
      <button onClick={() => refreshEmailState(undefined, { pendingEmail: null })}>annulla senza messaggio</button>
      <button onClick={() => refreshEmailState('', { verified: true, email: 'nuovo@example.com', pendingEmail: null, blocked: false })}>conferma</button>
    </div>
  );
};
const stateOf = () => JSON.parse(screen.getByTestId('state').textContent);

describe('refreshEmailState con i campi della risposta', () => {
  const mountProbe = async (extra) => {
    readReply = () => Promise.resolve(json(readBody(extra)));
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(stateOf()).not.toBeNull());
  };

  it('una rilettura partita prima dell\'operazione e risolta dopo, con lo stato vecchio, non copre quello nuovo', async () => {
    await mountProbe({ pending_email: 'nuovo@example.com' });
    const pending = [];
    readReply = () => new Promise((resolve) => pending.push(resolve));
    fireEvent.click(screen.getByText('semplice')); // lettura vecchia, in volo
    await waitFor(() => expect(pending.length).toBe(1));
    fireEvent.click(screen.getByText('annulla')); // l'operazione è riuscita: lettura nuova
    await waitFor(() => expect(stateOf().pendingEmail).toBeNull());
    await waitFor(() => expect(pending.length).toBe(2));

    await act(async () => { pending[0](json(readBody({ pending_email: 'nuovo@example.com' }))); }); // vecchia: il cambio c'è ancora
    expect(stateOf().pendingEmail).toBeNull();
    await act(async () => { pending[1](json(readBody())); });
    expect(stateOf().pendingEmail).toBeNull();
  });

  it('senza messaggio, con una lettura già in corso, i campi noti si scrivono lo stesso e la lettura vecchia non li copre', async () => {
    await mountProbe({ pending_email: 'nuovo@example.com' });
    const pending = [];
    readReply = () => new Promise((resolve) => pending.push(resolve));
    fireEvent.click(screen.getByText('semplice')); // lettura vecchia, in volo
    await waitFor(() => expect(pending.length).toBe(1));

    fireEvent.click(screen.getByText('annulla senza messaggio'));

    await waitFor(() => expect(stateOf().pendingEmail).toBeNull());
    await waitFor(() => expect(pending.length).toBe(2)); // parte una lettura nuova
    await act(async () => { pending[0](json(readBody({ pending_email: 'nuovo@example.com' }))); });
    expect(stateOf().pendingEmail).toBeNull();
  });

  it('con la rilettura riuscita lo stato è quello del server, non quello scritto', async () => {
    await mountProbe();
    readReply = () => Promise.resolve(json(readBody({ email: 'dal.server@example.com', pending_email: 'ancora@example.com' })));

    fireEvent.click(screen.getByText('annulla'));

    await waitFor(() => expect(stateOf()).toMatchObject({ email: 'dal.server@example.com', pendingEmail: 'ancora@example.com' }));
  });

  it('senza stato letto, la conferma si scrive lo stesso su una base «confermata»', async () => {
    localStorage.removeItem('isLoggedIn'); // niente lettura all'apertura: lo stato è null
    readFailsNow();
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(stateOf()).toBeNull();

    fireEvent.click(screen.getByText('conferma'));

    await waitFor(() => expect(stateOf()).toMatchObject({ verified: true, email: 'nuovo@example.com', pendingEmail: null, blocked: false, outcome: '' }));
  });

  it('senza stato letto, un annullamento non inventa uno stato (potrebbe far comparire «confermata» a un account che non lo è)', async () => {
    localStorage.removeItem('isLoggedIn');
    readFailsNow();
    render(<AuthProvider><Probe /></AuthProvider>);

    fireEvent.click(screen.getByText('annulla'));
    await waitFor(() => expect(backend).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });

    expect(stateOf()).toBeNull();
  });
});

// Accesso: una seconda rilettura dopo 5 secondi se la prima non riesce. I timer sono finti (solo setTimeout), le
// rilettura rispondono subito
describe('accesso: seconda rilettura', () => {
  const Login = () => {
    const { login, logout, emailState, refreshEmailState } = useAuth();
    return (
      <div>
        <button onClick={() => login({ id: 1, username: 'mario', locale: 'it' })}>entra</button>
        <button onClick={logout}>esci</button>
        <button onClick={() => refreshEmailState()}>semplice</button>
        <output data-testid="state">{JSON.stringify(emailState)}</output>
      </div>
    );
  };
  const reads = () => backend.mock.calls.filter(([url]) => String(url).includes('user/read.php')).length;
  const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const mountLogin = () => {
    localStorage.removeItem('isLoggedIn');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // La pagina di uscita non esiste in jsdom
    vi.stubGlobal('location', { origin: 'http://localhost', pathname: '/', search: '', hash: '', href: '/' });
    return render(<AuthProvider><Login /></AuthProvider>);
  };

  const failures = {
    'la rete cade': fetchFails,
    'il server risponde con un errore': () => Promise.resolve(json({ success: false }, 500)),
    'la risposta ha success falso': () => Promise.resolve(json({ success: false })),
  };
  it.each(Object.entries(failures))('prima rilettura fallita (%s), seconda dopo 5 secondi che riesce: lo stato è quello letto', async (_name, fails) => {
    mountLogin();
    readReply = fails;
    fireEvent.click(screen.getByText('entra'));
    await tick();
    expect(reads()).toBe(1);
    expect(stateOf()).toBeNull();
    readReply = () => Promise.resolve(json(readBody(unverified)));

    await tick(4999);
    expect(reads()).toBe(1);
    await tick(1);

    expect(reads()).toBe(2);
    expect(stateOf()).toMatchObject({ verified: false, daysLeft: 5 });
  });

  it('due accessi nei 5 secondi: un solo secondo tentativo in tutto', async () => {
    mountLogin();
    readReply = fetchFails;
    fireEvent.click(screen.getByText('entra'));
    await tick();
    fireEvent.click(screen.getByText('entra'));
    await tick();
    expect(reads()).toBe(2);

    await tick(5000);
    await tick(60000);

    expect(reads()).toBe(3);
  });

  it('un solo secondo tentativo: se anche questo cade non ce ne sono altri', async () => {
    mountLogin();
    readReply = fetchFails;
    fireEvent.click(screen.getByText('entra'));
    await tick(5000);
    expect(reads()).toBe(2);

    await tick(60000);

    expect(reads()).toBe(2);
  });

  it('uscita prima dei 5 secondi: nessuna seconda lettura', async () => {
    mountLogin();
    readReply = fetchFails;
    fireEvent.click(screen.getByText('entra'));
    await tick();
    fireEvent.click(screen.getByText('esci'));
    await tick();

    await tick(10000);

    expect(reads()).toBe(1);
  });

  it('uscita mentre la prima rilettura è ancora in corso: nessuna seconda lettura', async () => {
    mountLogin();
    let fail;
    readReply = () => new Promise((resolve, reject) => { fail = reject; });
    fireEvent.click(screen.getByText('entra'));
    await tick();
    fireEvent.click(screen.getByText('esci'));
    await tick();
    fail(new TypeError('Failed to fetch'));
    await tick();

    await tick(10000);

    expect(reads()).toBe(1);
  });

  it('smontaggio prima dei 5 secondi: nessuna seconda lettura', async () => {
    const { unmount } = mountLogin();
    readReply = fetchFails;
    fireEvent.click(screen.getByText('entra'));
    await tick();
    unmount();

    await tick(10000);

    expect(reads()).toBe(1);
  });

  it('prima rilettura riuscita: nessun secondo tentativo', async () => {
    mountLogin();
    readReply = () => Promise.resolve(json(readBody(unverified)));
    fireEvent.click(screen.getByText('entra'));
    await tick();
    expect(stateOf()).toMatchObject({ verified: false });

    await tick(10000);

    expect(reads()).toBe(1);
  });

  it('un\'altra rilettura riuscita nei 5 secondi: nessun secondo tentativo', async () => {
    mountLogin();
    readReply = fetchFails;
    fireEvent.click(screen.getByText('entra'));
    await tick();
    readReply = () => Promise.resolve(json(readBody(unverified)));
    fireEvent.click(screen.getByText('semplice'));
    await tick();
    expect(reads()).toBe(2);

    await tick(10000);

    expect(reads()).toBe(2);
  });
});
