// Registrazione in due passaggi: il primo controlla l'account (anche con check_availability.php),
// il secondo chiede il profilo. La fetch è il confine.
import { ownRulesOf } from '../test/containerCss';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { format, subYears, subDays, startOfToday } from 'date-fns';
import { MemoryRouter } from 'react-router-dom';
import Register from './Register';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import i18n from '../i18n';
import { notJson } from '../test/dom';
import { describedBy } from '../test/accessibleNames';
import { mockPointer } from '../test/pointer';
import { pinLocalClock } from '../test/timeZone';
import { birthFieldChange } from '../test/birthFieldSpy';

const { navigate, auth } = vi.hoisted(() => ({
  navigate: vi.fn(),
  auth: { user: null, isLoggedIn: false, loading: false, login: vi.fn(), openEmailDialog: vi.fn() },
}));
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => navigate }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

// Il campo data vero, con l'onChange della data di nascita a portata di test (vedi src/test/birthFieldSpy.js)
vi.mock('../components/LabeledDatePicker', async (importOriginal) => (
  (await import('../test/birthFieldSpy')).spyOnBirthField(await importOriginal())
));

const availability = (body) => vi.fn(() => Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true, ...body }) }));

// Al caricamento il modulo chiede la proposta dell'unità di peso (vedi Register.unit.test.jsx): qui non conta, i test
// controllano le richieste dei passi, quindi la si toglie dalle chiamate registrate.
const renderRegister = (entry = '/') => {
  const view = render(<MemoryRouter initialEntries={[entry]}><ThemeModeProvider><Register /></ThemeModeProvider></MemoryRouter>);
  fetch.mockClear();
  return view;
};

const fillStep1 = ({ confirm = 'Segreta!2026', confirmLabel = /^Conferma password/ } = {}) => {
  fireEvent.change(screen.getByLabelText(/^Username/), { target: { value: 'mario88' } });
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'mario@example.com' } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
  fireEvent.change(screen.getByLabelText(confirmLabel), { target: { value: confirm } });
};

beforeEach(() => {
  navigate.mockClear();
  auth.login.mockClear();
  auth.openEmailDialog.mockClear();
  vi.stubGlobal('fetch', availability({ username_taken: false, email_taken: false }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('informativa e termini', () => {
  const goToStep2 = async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Passo 2 di 2');
  };

  it('in italiano i link portano alle pagine italiane', async () => {
    await goToStep2();
    expect(screen.getByRole('link', { name: 'termini d\'uso' }).getAttribute('href')).toBe('/termini.html');
    expect(screen.getByRole('link', { name: 'informativa privacy' }).getAttribute('href')).toBe('/privacy.html');
  });

  it('in inglese i link portano alle pagine inglesi', async () => {
    await i18n.changeLanguage('en');
    renderRegister();
    fillStep1({ confirmLabel: /^Confirm password/ });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText(/Step 2 of 2/);
    expect(screen.getByRole('link', { name: 'terms of use' }).getAttribute('href')).toBe('/en/terms.html');
    expect(screen.getByRole('link', { name: 'privacy policy' }).getAttribute('href')).toBe('/en/privacy.html');
  });
});

describe('registrazione in due passaggi', () => {
  it('le password diverse fermano il primo passo, senza chiamare il server', async () => {
    renderRegister();
    fillStep1({ confirm: 'Diversa!2026' });
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    // La riga collegata al campo e, a parte, la regione di annuncio
    await waitFor(() => expect(describedBy(screen.getByLabelText(/^Conferma password/))).toBe('Le password non coincidono'));
    expect(screen.getByRole('status').textContent).toBe('Le password non coincidono');
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText('Passo 1 di 2')).toBeTruthy();
  });

  it('con dati validi e liberi passa al profilo', async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(await screen.findByText('Il tuo profilo')).toBeTruthy();
    expect(screen.getByText('Passo 2 di 2')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('check_availability.php'), expect.anything());
  });

  it('username già preso: resta al primo passo con l\'errore sul campo', async () => {
    vi.stubGlobal('fetch', availability({ username_taken: true, email_taken: false }));
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(await screen.findByText('Questo username è già preso')).toBeTruthy();
    expect(screen.getByText('Passo 1 di 2')).toBeTruthy();
  });

  it('email già registrata: propone accesso e recupero password', async () => {
    vi.stubGlobal('fetch', availability({ username_taken: false, email_taken: true }));
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(await screen.findByRole('link', { name: 'accedi' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'recupera la password' })).toBeTruthy();
  });

  it('correggendo la conferma l\'errore sparisce mentre si scrive, non al clic su Avanti', async () => {
    renderRegister();
    fillStep1({ confirm: 'Diversa!2026' });
    fireEvent.blur(screen.getByLabelText(/^Conferma password/));
    expect(describedBy(screen.getByLabelText(/^Conferma password/))).toBe('Le password non coincidono');
    fireEvent.change(screen.getByLabelText(/^Conferma password/), { target: { value: 'Segreta!2026' } });
    expect(screen.queryByText('Le password non coincidono')).toBeNull();
  });

  it('tornando indietro i dati del primo passo restano', async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Indietro' }));
    expect(screen.getByLabelText(/^Username/).value).toBe('mario88');
    expect(screen.getByLabelText(/^Email/).value).toBe('mario@example.com');
  });
});

describe('errori annunciati e focus sul primo campo sbagliato (WCAG 3.3.1, 4.1.3)', () => {
  // Con il puntatore preciso il selettore di date è il campo da digitare (in jsdom, senza, sarebbe di sola lettura)
  beforeEach(() => mockPointer(true));
  const goToStep2 = async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Il tuo profilo');
  };

  // Sesso e termini, poi invio: la data di nascita la mette il test
  const submitStep2 = () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Sesso/ }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Maschio/ }));
    fireEvent.click(screen.getByRole('checkbox'));
    fetch.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
  };

  it('primo passo: email non valida, errore collegato al campo e focus lì (non su "Avanti")', async () => {
    renderRegister();
    fillStep1();
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'mario' } });
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    const email = screen.getByLabelText(/^Email/);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(email)).toBe('Inserisci un\'email valida');
    expect(document.activeElement).toBe(email);
  });

  it('primo passo: con più errori il focus va sul primo campo dell\'elenco', async () => {
    renderRegister();
    fillStep1({ confirm: 'Diversa!2026' });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(document.activeElement).toBe(screen.getByLabelText(/^Email/));
    expect(screen.getByLabelText(/^Conferma password/).getAttribute('aria-invalid')).toBe('true');
  });

  it('primo passo: email già registrata (risposta del server), focus sul campo', async () => {
    vi.stubGlobal('fetch', availability({ username_taken: false, email_taken: true }));
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByRole('link', { name: 'accedi' });
    expect(document.activeElement).toBe(screen.getByLabelText(/^Email/));
  });

  it('secondo passo senza dati: errore sotto data, sesso e termini, focus sulla data, nessun avviso generico', async () => {
    await goToStep2();
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
    const birth = screen.getByLabelText(/^Data di nascita/);
    expect(birth.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(birth)).toBe('Inserisci la data di nascita');
    const gender = screen.getByRole('combobox', { name: /Sesso/ });
    expect(gender.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(gender)).toBe('Seleziona il sesso');
    const terms = screen.getByRole('checkbox');
    expect(describedBy(terms)).toBe('Per registrarti devi accettare i termini d\'uso e l\'informativa privacy');
    expect(document.activeElement).toBe(birth);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(['21/07/0085', '21/07/1900'])('secondo passo: una data di nascita oltre i 100 anni (%s) dà un errore sul campo, senza chiamare il server', async (value) => {
    await goToStep2();
    fetch.mockClear();
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
    const birth = screen.getByLabelText(/^Data di nascita/);
    expect(birth.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(birth)).toBe('Inserisci una data di nascita valida');
    expect(document.activeElement).toBe(birth);
    expect(fetch).not.toHaveBeenCalled();
  });

  // Il server accetta esattamente 100 anni (rifiuta birth < oggi - 100 anni): oggi di 100 anni fa passa, il giorno prima no
  describe.each(['UTC', 'Europe/Rome', 'America/Los_Angeles', 'Asia/Tokyo'])('confine dei 100 anni (%s)', (zone) => {
    // Fuso e orologio a mezzogiorno di quel fuso (una corsa a cavallo della mezzanotte non cambia «oggi»)
    beforeEach(() => pinLocalClock(zone, 2026, 10, 15, 12, 0));
    afterEach(() => vi.useRealTimers());

    // La data si calcola dopo il fuso: «oggi» dipende da lì
    const submitWith = async (dateFor) => {
      await goToStep2();
      fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: format(dateFor(), 'dd/MM/yyyy') } });
      submitStep2();
    };

    it('esattamente 100 anni fa oggi: la richiesta parte', async () => {
      await submitWith(() => subYears(startOfToday(), 100));
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
      expect(JSON.parse(fetch.mock.calls[0][1].body).birth_date).toBe(format(subYears(startOfToday(), 100), 'yyyy-MM-dd'));
      expect(screen.getByLabelText(/^Data di nascita/).getAttribute('aria-invalid')).not.toBe('true');
    });

    it('un giorno prima: errore sul campo, nessuna richiesta', async () => {
      await submitWith(() => subDays(subYears(startOfToday(), 100), 1));
      expect(screen.getByLabelText(/^Data di nascita/).getAttribute('aria-invalid')).toBe('true');
      expect(describedBy(screen.getByLabelText(/^Data di nascita/))).toBe('Inserisci una data di nascita valida');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  it('secondo passo: un Invalid Date (campo scritto a metà) è una data non valida: errore sul campo, fuoco, nessuna richiesta', async () => {
    await goToStep2();
    act(() => birthFieldChange.current(new Date(NaN)));
    submitStep2();
    const birth = screen.getByLabelText(/^Data di nascita/);
    expect(birth.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(birth)).toBe('Inserisci una data di nascita valida');
    expect(document.activeElement).toBe(birth);
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('secondo passo: la data di nascita dichiara a cosa serve (autocomplete bday), le altre date no', async () => {
    await goToStep2();
    expect(screen.getByLabelText(/^Data di nascita/).getAttribute('autocomplete')).toBe('bday');
    expect(screen.getByLabelText(/^Mese inizio allenamento/).getAttribute('autocomplete')).not.toBe('bday');
  });

  it('secondo passo: con la data giusta il primo errore è il sesso e il focus va sul suo campo', async () => {
    await goToStep2();
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: '01/01/1990' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
    expect(screen.getByLabelText(/^Data di nascita/).getAttribute('aria-invalid')).not.toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: /Sesso/ }));
  });

  it('un errore del server resta un avviso generico con role="alert"', async () => {
    await goToStep2();
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: '01/01/1990' } });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'Server in manutenzione' }) })));
    submitStep2();
    expect((await screen.findByRole('alert')).textContent).toBe('Server in manutenzione');
  });

  it('rete assente alla registrazione: il testo tradotto, non quello del browser', async () => {
    await goToStep2();
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: '01/01/1990' } });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    submitStep2();
    expect((await screen.findByRole('alert')).textContent).toBe('Connessione non riuscita. Riprova.');
  });

  it('risposta che non è JSON alla registrazione (504 in HTML): il server non risponde', async () => {
    await goToStep2();
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: '01/01/1990' } });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(notJson())));
    submitStep2();
    expect((await screen.findByRole('alert')).textContent).toBe('Il server non risponde. Riprova tra poco.');
  });

  it('correggere un campo del secondo passo toglie il suo errore', async () => {
    await goToStep2();
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
    fireEvent.click(screen.getByRole('checkbox'));
    expect(describedBy(screen.getByRole('checkbox'))).toBeUndefined();
  });
});

// 2.5.3 e 4.1.2: su telefono (puntatore non preciso, e in jsdom di default) il campo data è di sola lettura e apre un
// dialogo; il suo nome accessibile deve contenere l'etichetta visibile, non sostituirla con un testo generico.
describe('campi data su telefono: il nome contiene l\'etichetta visibile', () => {
  it('data di nascita e mese di inizio allenamento', async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Il tuo profilo');
    expect(screen.getByRole('textbox', { name: /^Data di nascita/ })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /^Mese inizio allenamento/ })).toBeTruthy();
  });
});

// Senza data scelta il calendario si apre sulla vista anni, centrata su 30 anni fa (non sul mese di «oggi - 14 anni»);
// poi si sceglie il mese e il giorno.
describe('calendario della data di nascita: apertura su un anno sensato', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
  });
  afterEach(() => { vi.useRealTimers(); });

  const field = () => screen.getByRole('textbox', { name: /^Data di nascita/ });
  const openBirthPicker = async () => {
    fireEvent.click(field());
    return screen.findByRole('dialog');
  };
  const goToStep2 = async () => {
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Il tuo profilo');
  };

  it('senza data scelta si apre sulla scelta dell\'anno, con 30 anni fa come anno di riferimento', async () => {
    await goToStep2();
    const dialog = await openBirthPicker();
    // vista anni, non la griglia dei giorni; solo l'anno di riferimento (2026 - 30) è raggiungibile con Tab
    expect(within(dialog).queryByRole('gridcell', { name: '15' })).toBeNull();
    expect(within(dialog).getByRole('radio', { name: '1996' }).tabIndex).toBe(0);
    expect(within(dialog).getByRole('radio', { name: '2012' }).tabIndex).toBe(-1);
  });

  it('dopo l\'anno si sceglie il mese, poi il giorno di quel mese', async () => {
    await goToStep2();
    const dialog = await openBirthPicker();
    fireEvent.click(within(dialog).getByRole('radio', { name: '1996' }));
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'marzo' }));
    expect(await within(dialog).findByText(/marzo 1996/i)).toBeTruthy();
    // marzo ha 31 giorni (giugno, il mese di oggi, ne ha 30)
    expect(within(dialog).getByRole('gridcell', { name: '31' })).toBeTruthy();
  });

  it('con una data già scelta si apre sul suo mese, non sulla scelta dell\'anno', async () => {
    await goToStep2();
    let dialog = await openBirthPicker();
    fireEvent.click(within(dialog).getByRole('radio', { name: '1996' }));
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'marzo' }));
    fireEvent.click(await within(dialog).findByRole('gridcell', { name: '10' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    dialog = await openBirthPicker();
    expect(within(dialog).getByText(/marzo 1996/i)).toBeTruthy();
    expect(within(dialog).getByRole('gridcell', { name: '10', selected: true })).toBeTruthy();
  });
});

describe('conferma password: riga riservata', () => {
  const confirmField = () => screen.getByLabelText(/^Conferma password/);
  const typeConfirm = (value) => fireEvent.change(confirmField(), { target: { value } });
  const typePassword = (value) => fireEvent.change(screen.getByLabelText(/^Password/), { target: { value } });
  const live = () => screen.getByRole('status').textContent;
  const row = () => describedBy(confirmField());

  const setUp = () => {
    renderRegister();
    typePassword('Segreta!2026');
  };

  it('a campo vuoto c\'è il suggerimento grigio, collegato al campo', () => {
    setUp();
    expect(row()).toBe('Riscrivi la stessa password');
    expect(confirmField().getAttribute('aria-invalid')).toBe('false');
    expect(live()).toBe('');
  });

  it('mentre si scrive diverso resta il suggerimento: niente rosso, niente annuncio', () => {
    setUp();
    typeConfirm('Segreta!20');
    typeConfirm('Segreta!2027');
    expect(row()).toBe('Riscrivi la stessa password');
    expect(confirmField().getAttribute('aria-invalid')).toBe('false');
    expect(live()).toBe('');
  });

  it('appena uguali compare la spunta con le parole, e si annuncia', () => {
    setUp();
    typeConfirm('Segreta!2026');
    expect(row()).toBe('Le password coincidono');
    expect(live()).toBe('Le password coincidono');
    expect(confirmField().getAttribute('aria-invalid')).toBe('false');
  });

  it('uscendo dal campo con password diverse compare il rosso, e si annuncia', () => {
    setUp();
    typeConfirm('Segreta!20');
    fireEvent.blur(confirmField());
    expect(row()).toBe('Le password non coincidono');
    expect(confirmField().getAttribute('aria-invalid')).toBe('true');
    expect(live()).toBe('Le password non coincidono');
  });

  it('dopo il rosso il primo tasto riporta al suggerimento e svuota l\'annuncio', () => {
    setUp();
    typeConfirm('Segreta!20');
    fireEvent.blur(confirmField());
    typeConfirm('Segreta!202');
    expect(row()).toBe('Riscrivi la stessa password');
    expect(confirmField().getAttribute('aria-invalid')).toBe('false');
    expect(live()).toBe('');
  });

  it('il pulsante occhio non è un\'uscita dal campo: né clic né Tab', () => {
    setUp();
    typeConfirm('Segreta!20');
    const eye = screen.getByRole('button', { name: 'Mostra o nascondi la conferma della password' });
    fireEvent.blur(confirmField(), { relatedTarget: eye });
    expect(row()).toBe('Riscrivi la stessa password');
    // Il clic non deve togliere il focus al campo: il mouseDown dell'occhio è annullato (fireEvent restituisce false)
    expect(fireEvent.mouseDown(eye)).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Mostra o nascondi la password' }))).toBe(false);
    fireEvent.click(eye);
    expect(row()).toBe('Riscrivi la stessa password');
    fireEvent.blur(eye, { relatedTarget: document.body });
    expect(row()).toBe('Le password non coincidono');
  });

  it('«Avanti» con la conferma diversa mostra il rosso, senza chiamare il server', () => {
    setUp();
    typeConfirm('Segreta!20');
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(row()).toBe('Le password non coincidono');
    expect(confirmField().getAttribute('aria-invalid')).toBe('true');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('«Avanti» con la conferma vuota: errore rosso nella stessa riga, che sparisce al primo tasto', () => {
    setUp();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(row()).toBe('Le password non coincidono');
    expect(confirmField().getAttribute('aria-invalid')).toBe('true');
    expect(live()).toBe('');
    typeConfirm('S');
    expect(row()).toBe('Riscrivi la stessa password');
    expect(confirmField().getAttribute('aria-invalid')).toBe('false');
  });

  it('cambiando la password: uguali, spunta subito; diverse, suggerimento e poi rosso all\'uscita dal campo', () => {
    setUp();
    typeConfirm('Segreta!2027');
    typePassword('Segreta!2027');
    expect(row()).toBe('Le password coincidono');
    typePassword('Segreta!20');
    expect(row()).toBe('Riscrivi la stessa password');
    fireEvent.blur(screen.getByLabelText(/^Password/));
    expect(row()).toBe('Le password non coincidono');
  });

  it('il suggerimento e l\'esito in inglese', async () => {
    await i18n.changeLanguage('en');
    renderRegister();
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'Segreta!2026' } });
    const field = screen.getByLabelText(/^Confirm password/);
    expect(describedBy(field)).toBe('Type the same password again');
    fireEvent.change(field, { target: { value: 'Segreta!2026' } });
    expect(describedBy(field)).toBe('Passwords match');
    expect(screen.getByRole('status').textContent).toBe('Passwords match');
    fireEvent.change(field, { target: { value: 'Segreta!20' } });
    fireEvent.blur(field);
    expect(describedBy(field)).toBe("Passwords don't match");
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('status').textContent).toBe("Passwords don't match");
  });
});


describe('dopo la registrazione: conferma dell\'email', () => {
  // Il passaggio a «Accedi» dopo 1500 ms: il timer vero non parte (non deve scattare dentro un altro test),
  // il test lo fa scattare quando vuole
  let held;
  let timerSpy;
  beforeEach(() => {
    mockPointer(true);
    const real = globalThis.setTimeout;
    held = [];
    timerSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...args) => {
      if (ms === 1500) { held.push(fn); return 0; }
      return real(fn, ms, ...args);
    });
  });
  afterEach(() => { timerSpy.mockRestore(); });
  const answer = (url, body, status = 200) => ({ ok: status < 400, status, json: async () => body, url });
  const registerAs = async ({ loginOk = true, loginFails = null, registerFails = null, entry } = {}) => {
    fetch.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('register.php')) {
        if (registerFails) return Promise.reject(registerFails);
        return Promise.resolve(answer(url, { success: true, message: 'ok' }, 201));
      }
      if (url.includes('login.php')) {
        if (loginFails) return Promise.reject(loginFails);
        return Promise.resolve(loginOk
          ? answer(url, { success: true, user: { id: 7, username: 'mario88', locale: 'it' } })
          : answer(url, { success: false }, 401));
      }
      return Promise.resolve(answer(url, { success: true, username_taken: false, email_taken: false }));
    });
    renderRegister(entry);
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Il tuo profilo');
    fireEvent.change(screen.getByLabelText(/^Data di nascita/), { target: { value: format(subYears(startOfToday(), 30), 'dd/MM/yyyy') } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Sesso/ }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Maschio/ }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Registrati' }));
  };

  it('registrazione e accesso riusciti: si apre la finestra del codice e si va comunque alla pagina di arrivo', async () => {
    await registerAs();
    await waitFor(() => expect(auth.openEmailDialog).toHaveBeenCalledTimes(1));
    expect(auth.login).toHaveBeenCalledWith({ id: 7, username: 'mario88', locale: 'it' });
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('se l\'accesso automatico non riesce non apre nulla: si va a «Accedi»', async () => {
    await registerAs({ loginOk: false });
    await waitFor(() => expect(screen.getByText(/Registrazione completata/i)).toBeTruthy());
    expect(auth.openEmailDialog).not.toHaveBeenCalled();
  });

  // L'account esiste già: se cade solo l'accesso automatico non si invita a riprovare (riprovando il server risponde 409)
  it.each([
    ['rete assente', () => new TypeError('Failed to fetch')],
    ['tempo scaduto', () => new DOMException('The operation timed out.', 'TimeoutError')],
    ['richiesta interrotta', () => new DOMException('The operation was aborted.', 'AbortError')],
  ])('se l\'accesso automatico cade (%s) l\'esito è lo stesso: «Registrazione completata» e poi «Accedi»', async (_, makeError) => {
    await registerAs({ loginFails: makeError() });
    await screen.findByText(/Registrazione completata/i);
    expect(document.body.querySelector('.MuiAlert-colorError')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Connessione non riuscita|Riprova/);
    expect(auth.login).not.toHaveBeenCalled();
    expect(auth.openEmailDialog).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(held).toHaveLength(1);
    held[0]();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('se l\'accesso automatico cade e c\'era una pagina di arrivo, «Accedi» la riceve', async () => {
    await registerAs({ loginFails: new TypeError('Failed to fetch'), entry: '/register?next=/schede' });
    await screen.findByText(/Registrazione completata/i);
    held[0]();
    expect(navigate).toHaveBeenCalledWith('/login?next=%2Fschede');
  });

  it('se l\'accesso automatico cade, register.php e login.php partono una volta sola', async () => {
    await registerAs({ loginFails: new TypeError('Failed to fetch') });
    await screen.findByText(/Registrazione completata/i);
    const calls = (name) => fetch.mock.calls.filter(([url]) => String(url).includes(name)).length;
    expect(calls('register.php')).toBe(1);
    expect(calls('login.php')).toBe(1);
  });

  it('un errore di register.php resta quello di oggi: testo tradotto e nessun passaggio a «Accedi»', async () => {
    await registerAs({ registerFails: new TypeError('Failed to fetch') });
    expect((await screen.findByRole('alert')).textContent).toMatch(/Connessione non riuscita/);
    expect(held).toHaveLength(0);
    expect(screen.queryByText(/Registrazione completata/i)).toBeNull();
  });
});

describe('testo al 200%', () => {
  it('secondo passo: «Indietro» e «Registrati» vanno su due righe quando non stanno affiancati (la parola non si spezza)', async () => {
    mockPointer(true);
    renderRegister();
    fillStep1();
    fireEvent.click(screen.getByRole('button', { name: 'Avanti' }));
    await screen.findByText('Il tuo profilo');
    const submit = screen.getByRole('button', { name: 'Registrati' });
    expect(getComputedStyle(submit.parentElement).flexWrap).toBe('wrap');
    // con `flex: 1` la base è 0 e il pulsante non va mai a capo: resta largo 38 px e la parola si spezza. La base è la larghezza della parola
    expect(ownRulesOf(submit)).toMatch(/flex:1 1 auto/);
    expect(ownRulesOf(submit)).not.toMatch(/flex:1;|flex:1 1 0/);
  });
});
