// Pagina «Dati e privacy» (/account/dati): consenso alle misure corporee, gruppi mostrati e visibilità, esportazione.
// Colori scritti a mano: text.primary #1a1816, text.secondary #6b6663, semantico di successo #15803d. La fetch è il confine.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, fireEvent, waitFor, act } from '@testing-library/react';
import i18n from '../../i18n';
import { json, notJson, expectErrorInside } from '../../test/dom';
import { pinLocalClock } from '../../test/timeZone';
import { renderAccount } from '../../test/accountRoutes';

vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => () => {} }));
const auth = {};
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

const INK = 'rgb(26, 24, 22)';
const GREY = 'rgb(107, 102, 99)';
const GREEN = 'rgb(21, 128, 61)';
const WHITE = 'rgb(255, 255, 255)';

const groups = [
  { id: 7, name: 'Palestra Rossi', my_role: 'owner' },
  { id: 8, name: 'Amici del giovedì', my_role: 'member' },
];

beforeEach(async () => {
  await i18n.changeLanguage('it');
  Object.assign(auth, {
    user: { id: 1 }, isLoggedIn: true, loading: false, logout: () => {}, updateUser: () => {},
    emailState: { verified: true, email: 'mario@example.com', pendingEmail: null, blocked: false, daysLeft: null },
    openEmailDialog: vi.fn(), refreshEmailState: vi.fn(() => Promise.resolve()),
  });
  vi.stubGlobal('fetch', vi.fn((url) => {
    const u = String(url);
    if (u.includes('groups/list.php')) return Promise.resolve(json({ success: true, groups }));
    if (u.includes('user/consent.php')) return Promise.resolve(json({ success: true, consents: { terms: { granted: true, version: 1 }, health_data: { granted: true, version: 1 } } }));
    if (u.includes('user/read.php')) {
      return Promise.resolve(json({ success: true, id: 1, username: 'atleta_con_un_nome_molto_lungo', email: 'mario@example.com', created_at: '2025-03-01T10:00:00+01:00', weekly_goal_default: 3 }));
    }
    return Promise.resolve(json({ success: true, consents: [], id: 1, weekly_goal_default: 3 }));
  }));
  localStorage.setItem('themeMode', 'light');
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const mount = async (path = '/account/dati') => {
  const view = renderAccount(path);
  await screen.findByText('Palestra Rossi');
  return view;
};
const groupsCard = () => screen.getByText('Gruppi e visibilità', { selector: 'h2' }).closest('.MuiCard-root');

describe('Dati e privacy: le card', () => {
  it('consenso alle misure, poi gruppi e visibilità, poi esportazione, in quest\'ordine', async () => {
    await mount();
    const consent = screen.getByLabelText('Consenso al trattamento delle misure corporee');
    const groupsHeading = screen.getByText('Gruppi e visibilità', { selector: 'h2' });
    const exportTitle = screen.getByText('Esporta i tuoi dati');
    expect(consent.compareDocumentPosition(groupsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(groupsHeading.compareDocumentPosition(exportTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('la card del consenso per i dati di salute e quella della visibilità nei gruppi restano sempre', async () => {
    await mount();
    expect(screen.getByText('Gruppi e visibilità')).toBeTruthy();
    expect(screen.getByLabelText('Consenso al trattamento delle misure corporee')).toBeTruthy();
  });
});

describe('arrivo da un collegamento', () => {
  it('/account/dati#groups-shown: il fuoco è sul blocco «Cosa mostro»', async () => {
    await mount('/account/dati#groups-shown');
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('groups-shown')), { timeout: 10000 });
  });

  it('/account/dati#groups-list: il fuoco è sull\'elenco dei gruppi', async () => {
    await mount('/account/dati#groups-list');
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('groups-list')), { timeout: 10000 });
  });

  it('/account/dati#altro: la pagina si apre e il fuoco non va su nessuna delle due sezioni dei gruppi', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await mount('/account/dati#altro');
      await waitFor(() => expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true));
      expect(document.activeElement).not.toBe(document.getElementById('groups-shown'));
      expect(document.activeElement).not.toBe(document.getElementById('groups-list'));
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it('senza ancora il fuoco non si sposta', async () => {
    await mount();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('bottoni', () => {
  it('«Esporta» è outlined neutro: testo in inchiostro e bordo grigio visibile', async () => {
    await mount();
    const style = getComputedStyle(screen.getAllByRole('button', { name: 'Esporta' }).find((b) => b.classList.contains('MuiButton-outlined')));
    expect(style.color).toBe(INK);
    expect(style.borderColor).toBe(GREY);
  });

  it('«Gestisci» e «Esci» dei gruppi sono in inchiostro, non rosso del marchio né errore', async () => {
    await mount();
    const card = groupsCard();
    expect(getComputedStyle(within(card).getByRole('link', { name: 'Gestisci' })).color).toBe(INK);
    expect(getComputedStyle(within(card).getByRole('button', { name: 'Esci' })).color).toBe(INK);
  });
});

describe('gruppi', () => {
  it('i nomi dei gruppi sono link in inchiostro senza sottolineatura', async () => {
    await mount();
    const style = getComputedStyle(screen.getByRole('link', { name: 'Palestra Rossi' }));
    expect(style.color).toBe(INK);
    expect(style.textDecoration).not.toContain('underline');
  });
});

describe('informativa e termini', () => {
  it.each([['light', INK], ['dark', WHITE]])('in %s i due link hanno il colore del testo, sottolineati', async (mode, ink) => {
    localStorage.setItem('themeMode', mode);
    await mount();
    for (const [name, href] of [['Informativa privacy', '/privacy.html'], ['Termini d\'uso', '/termini.html']]) {
      const link = screen.getByRole('link', { name });
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      const style = getComputedStyle(link);
      expect(style.color).toBe(ink);
      expect(style.textDecoration).toContain('underline');
    }
  });

  it('in inglese i due link portano alle pagine inglesi', async () => {
    await i18n.changeLanguage('en');
    await mount();
    expect(screen.getByRole('link', { name: 'Privacy notice' }).getAttribute('href')).toBe('/en/privacy.html');
    expect(screen.getByRole('link', { name: 'Terms of use' }).getAttribute('href')).toBe('/en/terms.html');
  });
});

describe('interruttori e scelte', () => {
  it('l\'interruttore acceso non usa il rosso del marchio: verde semantico', async () => {
    await mount();
    const toggle = screen.getByLabelText('Consenso al trattamento delle misure corporee');
    await waitFor(() => expect(toggle.checked).toBe(true));
    const base = toggle.closest('.MuiSwitch-switchBase');
    expect(getComputedStyle(base).color).toBe(GREEN);
    expect(getComputedStyle(base.parentElement.querySelector('.MuiSwitch-track')).backgroundColor).toBe(GREEN);
  });
});

describe('interruttore delle misure corporee', () => {
  it('sta a destra del titolo «Misure corporee», come gli altri; testo e collegamenti sono sotto', async () => {
    await mount();
    const toggle = screen.getByLabelText('Consenso al trattamento delle misure corporee');
    const title = screen.getByText('Misure corporee');
    const row = title.parentElement;
    expect(getComputedStyle(row).display).toBe('flex');
    expect(getComputedStyle(row).justifyContent).toBe('space-between');
    // titolo e interruttore sono i due figli della riga, l'interruttore dopo il titolo (a destra)
    expect(row.contains(toggle)).toBe(true);
    expect(row.firstElementChild).toBe(title);
    expect(row.lastElementChild.contains(toggle)).toBe(true);
    for (const below of [screen.getByText(/^Peso e misure sono dati sulla salute/), screen.getByRole('link', { name: 'Informativa privacy' })]) {
      expect(row.contains(below)).toBe(false);
      expect(toggle.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe('conferma della revoca del consenso (cancella le misure)', () => {
  it('il corpo è a 16 px nel colore del testo principale; «Revoca e cancella le misure» è rosso pieno senza icona', async () => {
    await mount();
    fireEvent.click(screen.getByLabelText('Consenso al trattamento delle misure corporee'));
    const dialog = within(await screen.findByRole('dialog'));
    const corpo = dialog.getByText(/Se revochi il consenso/);
    expect(getComputedStyle(corpo).color).toBe(INK);
    expect(getComputedStyle(corpo).fontSize).toBe('16px');
    const conferma = dialog.getByRole('button', { name: 'Revoca e cancella le misure' });
    expect(conferma.querySelector('svg')).toBeNull();
    expect(getComputedStyle(conferma).backgroundColor).toBe('rgb(213, 0, 0)');
  });
});

describe('esporta i dati', () => {
  afterEach(() => vi.useRealTimers());

  // 00:30 a Roma è ancora ieri in UTC; 23:30 a New York è già domani in UTC
  it.each([['Europe/Rome', 0, 30], ['America/New_York', 23, 30]])('il file porta il giorno locale (%s, %i:%i), non quello UTC', async (zone, hour, minute) => {
    pinLocalClock(zone, 2026, 9, 20, hour, minute);
    await mount();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const names = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push(this.download); });
    fireEvent.click(screen.getAllByRole('button', { name: 'Esporta' })[0]);
    await waitFor(() => expect(names).toHaveLength(1));
    expect(names[0]).toBe('dati_liftindex_atleta_con_un_nome_molto_lungo_2026-10-20.json');
  });
});

describe('una rilettura dei dati', () => {
  const consentReads = () => fetch.mock.calls.filter(([url]) => String(url).includes('user/consent.php')).length;
  const accountReads = () => fetch.mock.calls.filter(([url]) => String(url).includes('user/read.php')).length;

  // La seconda lettura resta in sospeso finché il test non la lascia andare: la pagina deve restare montata mentre
  // aspetta e dopo la risposta, e il consenso non deve essere riletto neanche a lettura conclusa
  it('non smonta la pagina: il consenso non si rilegge, né durante la rilettura né dopo la sua risposta', async () => {
    const { rerenderAccount } = await mount();
    await waitFor(() => expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true));
    expect(consentReads()).toBe(1);

    const original = fetch;
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn((url, init) => (String(url).includes('user/read.php') ? held : original(url, init))));
    auth.user = { id: 1 };
    rerenderAccount();
    await waitFor(() => expect(accountReads()).toBe(1));
    expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();

    // La risposta arriva con un nome utente diverso (act scarica le promesse e gli effetti che ne seguono). Il segnale
    // che la pagina l'ha ricevuta è il nome del file esportato, che porta il nome nuovo
    await act(async () => {
      release(json({ success: true, id: 1, username: 'nome_nuovo', email: 'mario@example.com', created_at: '2025-03-01T10:00:00+01:00', weekly_goal_default: 3 }));
      await held;
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const names = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push(this.download); });
    try {
      fireEvent.click(screen.getAllByRole('button', { name: 'Esporta' })[0]);
      await waitFor(() => expect(names).toHaveLength(1));
    } finally {
      click.mockRestore();
    }
    expect(names[0]).toMatch(/^dati_liftindex_nome_nuovo_\d{4}-\d{2}-\d{2}\.json$/);
    expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(original.mock.calls.filter(([url]) => String(url).includes('user/consent.php'))).toHaveLength(1);
  });
});

describe('consenso alle misure: errore della richiesta', () => {
  // Con il consenso dato, l'interruttore apre la revoca; la conferma manda il POST. `answers` sono le risposte ai POST, una per
  // conferma (la prima fallisce, le altre servono ai test che confermano di nuovo); un `Promise` in sospeso lo comanda il test
  const mountWithRevokeAnswers = async (...answers) => {
    await mount();
    const original = fetch.getMockImplementation();
    fetch.mockImplementation((url, init) => (init?.method === 'POST' && String(url).includes('user/consent.php') ? answers.shift()() : original(url, init)));
    await waitFor(() => expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true));
  };
  const openRevoke = async () => {
    fireEvent.click(screen.getByLabelText('Consenso al trattamento delle misure corporee'));
    return within(await screen.findByRole('dialog'));
  };
  const confirm = (dialog) => fireEvent.click(dialog.getByRole('button', { name: 'Revoca e cancella le misure' }));
  const revokeWith = async (failure) => {
    await mountWithRevokeAnswers(failure);
    confirm(await openRevoke());
  };
  const alertText = () => within(screen.getByRole('dialog')).getByRole('alert').textContent;

  // L'errore della revoca si legge dentro la finestra (regione alert), non nella notifica della pagina
  it('rete assente: il testo tradotto, non quello del browser, dentro la finestra', async () => {
    await revokeWith(() => Promise.reject(new TypeError('Failed to fetch')));
    await expectErrorInside('Connessione non riuscita. Riprova.');
    expect(screen.queryByText('Failed to fetch')).toBeNull();
  });

  it('risposta che non è JSON (504 in HTML): il server non risponde, dentro la finestra', async () => {
    await revokeWith(() => Promise.resolve(notJson()));
    await expectErrorInside('Il server non risponde. Riprova tra poco.');
  });

  it('il messaggio del server resta quello, dentro la finestra', async () => {
    await revokeWith(() => Promise.resolve(json({ success: false, message: 'Revoca non riuscita' }, 400)));
    await expectErrorInside('Revoca non riuscita');
  });

  it('senza errore la regione c\'è ed è vuota', async () => {
    await mount();
    await waitFor(() => expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true));
    await openRevoke();
    expect(alertText()).toBe('');
  });

  it('dopo l\'errore la finestra è aperta e l\'interruttore ancora acceso', async () => {
    await revokeWith(() => Promise.reject(new TypeError('Failed to fetch')));
    await expectErrorInside('Connessione non riuscita. Riprova.');
    expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Revoca e cancella le misure' }).disabled).toBe(false);
  });

  it('seconda conferma: la regione si svuota quando parte e torna piena se cade di nuovo', async () => {
    let fail;
    await mountWithRevokeAnswers(
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => new Promise((_resolve, reject) => { fail = () => reject(new TypeError('Failed to fetch')); }),
    );
    const dialog = await openRevoke();
    confirm(dialog);
    await expectErrorInside('Connessione non riuscita. Riprova.');

    confirm(dialog);
    await waitFor(() => expect(alertText()).toBe(''));
    await act(async () => { fail(); });
    await expectErrorInside('Connessione non riuscita. Riprova.');
  });

  it('seconda conferma riuscita: la finestra si chiude e la riuscita esce nella notifica', async () => {
    await mountWithRevokeAnswers(
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Promise.resolve(json({ success: true, deleted_stats: 3 })),
    );
    const dialog = await openRevoke();
    confirm(dialog);
    await expectErrorInside('Connessione non riuscita. Riprova.');
    confirm(dialog);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Consenso revocato: le tue misure corporee sono state cancellate')).toBeTruthy();
    expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(false);
  });

  it('chiusa dopo un errore e riaperta: l\'errore vecchio non c\'è più', async () => {
    await revokeWith(() => Promise.reject(new TypeError('Failed to fetch')));
    await expectErrorInside('Connessione non riuscita. Riprova.');
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openRevoke();
    expect(alertText()).toBe('');
  });

  // Senza il consenso, l'interruttore lo concede subito (nessuna finestra): è l'altra riga di ConsentCard che mostra l'errore
  it('concessione con la rete assente: il testo tradotto, non quello del browser', async () => {
    const original = fetch.getMockImplementation();
    fetch.mockImplementation((url, init) => {
      if (!String(url).includes('user/consent.php')) return original(url, init);
      if (init?.method === 'POST') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(json({ success: true, consents: { terms: { granted: true, version: 1 }, health_data: { granted: false, version: null } } }));
    });
    await mount();
    const toggle = screen.getByLabelText('Consenso al trattamento delle misure corporee');
    // Finché i consensi non sono arrivati l'interruttore è spento e disabilitato: si aspetta che sia cliccabile
    await waitFor(() => expect(toggle.disabled).toBe(false));
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(await screen.findByText('Connessione non riuscita. Riprova.')).toBeTruthy();
    expect(screen.queryByText('Failed to fetch')).toBeNull();
  });
});

describe('«Scarica prima i miei dati» dentro la finestra di revoca', () => {
  const open = async () => {
    await mount();
    await waitFor(() => expect(screen.getByLabelText('Consenso al trattamento delle misure corporee').checked).toBe(true));
    fireEvent.click(screen.getByLabelText('Consenso al trattamento delle misure corporee'));
    return within(await screen.findByRole('dialog'));
  };
  const download = (dialog) => fireEvent.click(dialog.getByRole('button', { name: 'Scarica prima i miei dati' }));
  const regions = () => {
    const dialog = within(screen.getByRole('dialog'));
    return { status: dialog.getByRole('status').textContent, alert: dialog.getByRole('alert').textContent };
  };
  // L'esportazione parte da user/export.php: `answers` sono le sue risposte, una per scaricamento, in ordine (`down` la fa fallire; un
  // `Promise` in sospeso lo comanda il test); senza `exportAnswers` la richiesta riesce
  const exportAnswers = (...answers) => {
    const original = fetch.getMockImplementation();
    fetch.mockImplementation((url, init) => (String(url).includes('user/export.php') ? answers.shift()() : original(url, init)));
  };
  const down = () => Promise.reject(new TypeError('Failed to fetch'));

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('la riuscita si legge dentro la finestra (regione status), non nella notifica della pagina', async () => {
    const dialog = await open();
    download(dialog);
    await waitFor(() => expect(regions().status).toBe('Download completato con successo'));
    expect(regions().alert).toBe('');
    expect(screen.getAllByText('Download completato con successo')).toHaveLength(1);
  });

  it('l\'errore si legge dentro la finestra (regione alert), non nella notifica della pagina', async () => {
    exportAnswers(down);
    const dialog = await open();
    download(dialog);
    await expectErrorInside('Errore nell\'esportazione dei dati');
    expect(regions().status).toBe('');
  });

  // Il secondo scaricamento resta in sospeso: l'esito di prima sparisce quando parte, non quando arriva il nuovo
  it('un secondo scaricamento svuota l\'esito di prima appena parte', async () => {
    let finish;
    exportAnswers(down, () => new Promise((resolve) => { finish = () => resolve(json({ success: true, id: 1 })); }));
    const dialog = await open();
    download(dialog);
    await expectErrorInside('Errore nell\'esportazione dei dati');
    download(dialog);
    await waitFor(() => expect(regions()).toEqual({ status: '', alert: '' }));
    await act(async () => { finish(); });
    await waitFor(() => expect(regions()).toEqual({ status: 'Download completato con successo', alert: '' }));
  });

  it('chiusa e riaperta: l\'esito vecchio non c\'è più', async () => {
    const dialog = await open();
    download(dialog);
    await waitFor(() => expect(regions().status).toBe('Download completato con successo'));
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByLabelText('Consenso al trattamento delle misure corporee'));
    await screen.findByRole('dialog');
    expect(regions()).toEqual({ status: '', alert: '' });
  });

  // Lo scaricamento in sospeso: `finish()` lo fa riuscire, `fail()` lo fa fallire
  const hold = () => {
    const ends = {};
    exportAnswers(() => new Promise((resolve, reject) => {
      ends.finish = () => resolve(json({ success: true, id: 1 }));
      ends.fail = () => reject(new TypeError('Failed to fetch'));
    }));
    return { finish: () => act(async () => { ends.finish(); }), fail: () => act(async () => { ends.fail(); }) };
  };
  const closeDialog = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };
  const reopen = async () => {
    fireEvent.click(screen.getByLabelText('Consenso al trattamento delle misure corporee'));
    await screen.findByRole('dialog');
  };

  describe('con la finestra chiusa mentre scarica', () => {
    it('la riuscita esce nella notifica della pagina, e alla riapertura la finestra non ha esito', async () => {
      const { finish } = hold();
      download(await open());
      await closeDialog();
      await finish();
      expect(await screen.findByText('Download completato con successo')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
      await reopen();
      expect(regions()).toEqual({ status: '', alert: '' });
    });

    it('l\'errore esce nella notifica della pagina, e alla riapertura la finestra non ha esito', async () => {
      const { fail } = hold();
      download(await open());
      await closeDialog();
      await fail();
      expect(await screen.findByText('Errore nell\'esportazione dei dati')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
      await reopen();
      expect(regions()).toEqual({ status: '', alert: '' });
    });

    // È lo stesso scaricamento: la finestra riaperta parte senza esito e quando lo scaricamento finisce l'esito compare lì dentro
    it('riaperta con lo scaricamento ancora in corso: l\'esito compare nella finestra riaperta, non nella notifica', async () => {
      const { finish } = hold();
      download(await open());
      await closeDialog();
      await reopen();
      expect(regions()).toEqual({ status: '', alert: '' });
      expect(screen.getByRole('button', { name: 'Scarica prima i miei dati' }).disabled).toBe(true);
      await finish();
      await waitFor(() => expect(regions().status).toBe('Download completato con successo'));
      expect(screen.getAllByText('Download completato con successo')).toHaveLength(1);
    });

    it('riaperta con lo scaricamento in corso, l\'errore compare nella finestra riaperta', async () => {
      const { fail } = hold();
      download(await open());
      await closeDialog();
      await reopen();
      await fail();
      await expectErrorInside('Errore nell\'esportazione dei dati');
    });
  });

  it('revoca confermata mentre scarica: la finestra si chiude e l\'esito dello scaricamento esce nella notifica della pagina', async () => {
    const { finish } = hold();
    const dialog = await open();
    download(dialog);
    fireEvent.click(dialog.getByRole('button', { name: 'Revoca e cancella le misure' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Consenso revocato')).toBeTruthy();
    await finish();
    expect(await screen.findByText('Download completato con successo')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lo stesso scaricamento fuori dalla finestra (card «Esporta i tuoi dati») resta nella notifica della pagina', async () => {
    await mount();
    fireEvent.click(screen.getAllByRole('button', { name: 'Esporta' })[0]);
    expect(await screen.findByText('Download completato con successo')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('e il suo errore, fuori dalla finestra, resta nella notifica della pagina', async () => {
    await mount();
    exportAnswers(down);
    fireEvent.click(screen.getAllByRole('button', { name: 'Esporta' })[0]);
    expect(await screen.findByText('Errore nell\'esportazione dei dati')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
