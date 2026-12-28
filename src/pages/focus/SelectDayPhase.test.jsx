// Scelta del giorno: il gruppo resta raggiungibile da tastiera anche con un id scelto che non è fra i giorni
// Riga degli «Strumenti della serie» sotto «Inizia»: il conto, la finestra con i quattro interruttori, il fuoco che torna
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SelectDayPhase from './SelectDayPhase';
import { json } from '../../test/dom';
import { focusBarMetrics, FOCUS_BAR_EXPECTED } from '../../test/focusBar';
import { closed, staysOpen, deferred } from '../../test/settingRows';

const account = vi.hoisted(() => ({ user: undefined }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: account.user, updateUser: () => {} }) }));
beforeEach(() => { account.user = undefined; });

const noop = () => {};
const plan = { id: 1, name: 'Scheda', days: [{ id: 1, name: 'Push', exercises: [] }, { id: 2, name: 'Pull', exercises: [] }] };
const renderPhase = (selectedDayId) => render(
  <MemoryRouter><ThemeModeProvider>
    <SelectDayPhase activePlan={plan} selectedDayId={selectedDayId} selectedDay={null}
      onDayChange={noop} onStart={noop} onBack={noop} onGoToPlans={noop} />
  </ThemeModeProvider></MemoryRouter>,
);

describe('barra in alto', () => {
  it('stesse misure della barra dell\'allenamento: px 8, py 8, freccia 44x44', async () => {
    await i18n.changeLanguage('it');
    renderPhase(1);
    expect(focusBarMetrics(screen.getByRole('button', { name: 'Indietro' }))).toEqual(FOCUS_BAR_EXPECTED);
  });
});

describe('ordine di Tab sulle etichette dei giorni', () => {
  it('un id scelto che non è fra i giorni lascia la prima etichetta nell\'ordine di Tab', () => {
    renderPhase(99);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([0, -1]);
  });

  it('con un giorno scelto è quello nell\'ordine di Tab', () => {
    renderPhase(2);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, 0]);
  });
});

describe('peso delle etichette dei giorni', () => {
  it('l\'etichetta scelta e una non scelta hanno lo stesso peso, così la scelta non cambia la larghezza né manda a capo il nome', () => {
    renderPhase(1);
    const [scelta, nonScelta] = screen.getAllByRole('radio');
    expect(scelta.getAttribute('aria-checked')).toBe('true');
    expect(getComputedStyle(scelta).fontWeight).toBe(getComputedStyle(nonScelta).fontWeight);
  });
});

describe('riga degli strumenti della serie', () => {
  const row = () => screen.getByRole('button', { name: /Strumenti della serie/ });

  it.each([
    ['tutti accesi', undefined, '4 accesi su 4'],
    ['due accesi', { rest_timer_enabled: false, focus_tools: { technique: false } }, '2 accesi su 4'],
    ['uno acceso', { rest_timer_enabled: false, focus_tools: { technique: false, suggested_weight: false } }, '1 acceso su 4'],
    ['nessuno acceso', { rest_timer_enabled: false, focus_tools: { technique: false, suggested_weight: false, plates: false } }, 'Nessuno acceso'],
  ])('%s: %s', (_name, user, text) => {
    account.user = user;
    renderPhase(1);
    expect(within(row()).getByText(text)).toBeTruthy();
  });

  describe('in inglese', () => {
    beforeEach(() => i18n.changeLanguage('en'));
    afterEach(() => i18n.changeLanguage('it'));

    it('il conto ha i plurali giusti', () => {
      account.user = { rest_timer_enabled: false, focus_tools: { technique: false, suggested_weight: false } };
      renderPhase(1);
      expect(within(screen.getByRole('button', { name: /Set tools/ })).getByText('1 of 4 on')).toBeTruthy();
    });

    it('nessuno acceso', () => {
      account.user = { rest_timer_enabled: false, focus_tools: { technique: false, suggested_weight: false, plates: false } };
      renderPhase(1);
      expect(within(screen.getByRole('button', { name: /Set tools/ })).getByText('None on')).toBeTruthy();
    });
  });

  it('c\'è anche quando il giorno non è ancora scelto, sotto «Inizia»', () => {
    renderPhase(99);
    const start = screen.getByRole('button', { name: 'Inizia allenamento' });
    expect(start.compareDocumentPosition(row()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('titolo e conteggio sono impilati (conteggio sotto) e il titolo ha il carattere dei chip, come le etichette dei giorni', () => {
    renderPhase(1);
    const title = within(row()).getByText('Strumenti della serie');
    const count = within(row()).getByText('4 accesi su 4');
    expect(title.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.parentElement).toBe(count.parentElement);
    expect(getComputedStyle(title.parentElement).flexDirection).toBe('column');
    expect(getComputedStyle(title).fontFamily).toBe(getComputedStyle(screen.getAllByRole('radio')[0]).fontFamily);
  });

  it('è un bottone che apre una finestra', () => {
    renderPhase(1);
    expect(row().tagName).toBe('BUTTON');
    expect(row().getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('la finestra ha il titolo e i quattro interruttori; «Chiudi» la chiude e il fuoco torna alla riga', async () => {
    renderPhase(1);
    row().focus();
    fireEvent.click(row());
    const dialog = await screen.findByRole('dialog', { name: 'Strumenti della serie' });
    expect(within(dialog).getAllByRole('switch').map((s) => s.getAttribute('aria-label'))).toEqual(['Timer di recupero', 'Tecnica di intensità', 'Peso suggerito', 'Dischi']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(row()));
  });

  it('«Chiudi» è la X in testata, da 44 px, fuori dal titolo che dà il nome alla finestra; in fondo non c\'è nessun pulsante', async () => {
    renderPhase(1);
    fireEvent.click(row());
    const dialog = await screen.findByRole('dialog', { name: 'Strumenti della serie' });
    const close = within(dialog).getByRole('button', { name: 'Chiudi' });
    expect(getComputedStyle(close).height).toBe('44px');
    expect(within(dialog).getByRole('heading', { name: 'Strumenti della serie' }).contains(close)).toBe(false);
    expect(dialog.querySelector('.MuiDialogActions-root')).toBeNull();
    expect(within(dialog).queryAllByRole('button')).toEqual([close]);
  });

  // La finestra «Strumenti» non porta DIALOG_TEXT_SX: il titolo si spezza da solo, così a 320 px e al 200% non finisce sotto la X
  it('il titolo della finestra spezza le parole lunghe anche se la finestra non lo fa', async () => {
    renderPhase(1);
    fireEvent.click(row());
    const dialog = await screen.findByRole('dialog', { name: 'Strumenti della serie' });
    expect(getComputedStyle(dialog).overflowWrap).not.toBe('anywhere');
    expect(getComputedStyle(within(dialog).getByRole('heading', { name: 'Strumenti della serie' })).overflowWrap).toBe('anywhere');
  });

  it('Esc chiude la finestra e il fuoco torna alla riga', async () => {
    renderPhase(1);
    row().focus();
    fireEvent.click(row());
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(row()));
  });

  describe('esito dei cambi nella finestra', () => {
    afterEach(() => vi.unstubAllGlobals());
    const openDialog = async () => {
      renderPhase(1);
      fireEvent.click(row());
      return screen.findByRole('dialog');
    };

    it('l\'esito si legge dentro la finestra, in una regione «status»', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: true, rest_timer_enabled: true, focus_tools: { technique: false, suggested_weight: true } }))));
      const dialog = await openDialog();
      fireEvent.click(within(dialog).getByRole('switch', { name: 'Tecnica di intensità' }));
      await waitFor(() => expect(within(dialog).getByRole('status').textContent).toBe('Tecnica di intensità: spento'));
    });

    it('l\'errore si legge dentro la finestra, in una regione «alert»', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ success: false }, 500))));
      const dialog = await openDialog();
      fireEvent.click(within(dialog).getByRole('switch', { name: 'Peso suggerito' }));
      await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.'));
    });

    // Come in Account: con un salvataggio in corso la finestra resta aperta (Esc, «Chiudi»), così l'esito non si perde
    describe('durante un salvataggio', () => {
      const pressEsc = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
      // La finestra aperta con la fetch che resta in sospeso finché non si chiama pending.resolve
      const openWithPendingFetch = async () => {
        const pending = deferred();
        vi.stubGlobal('fetch', vi.fn(() => pending.promise));
        renderPhase(1);
        fireEvent.click(row());
        return { dialog: within(await screen.findByRole('dialog')), pending };
      };
      const toggleTechnique = async (dialog) => {
        fireEvent.click(dialog.getByRole('switch', { name: 'Tecnica di intensità' }));
        await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
      };
      const slowSave = async () => {
        const opened = await openWithPendingFetch();
        await toggleTechnique(opened.dialog);
        return opened;
      };

      it('Esc e «Chiudi» non la chiudono', async () => {
        const { dialog } = await slowSave();
        await waitFor(() => expect(dialog.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBe('true'));
        pressEsc();
        fireEvent.click(dialog.getByRole('button', { name: 'Chiudi' }));
        staysOpen();
      });

      it('arriva un rifiuto: l\'errore si legge nella finestra, poi si può chiudere', async () => {
        const { dialog, pending } = await slowSave();
        pressEsc();
        staysOpen();
        pending.resolve(json({ success: false }, 500));
        await waitFor(() => expect(dialog.getByRole('alert').textContent).toBe('Errore nel salvataggio. Riprova.'));
        await waitFor(() => expect(dialog.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull());
        staysOpen();
        fireEvent.click(dialog.getByRole('button', { name: 'Chiudi' }));
        await closed();
      });

      it.each([
        ['Esc', () => pressEsc()],
        ['«Chiudi»', (dialog) => fireEvent.click(dialog.getByRole('button', { name: 'Chiudi' }))],
      ])('a salvataggio finito si chiude con %s', async (_, close) => {
        const { dialog, pending } = await slowSave();
        pending.resolve(json({ success: true, rest_timer_enabled: true, focus_tools: { technique: false, suggested_weight: true } }));
        await waitFor(() => expect(dialog.getByRole('status').textContent).toBe('Tecnica di intensità: spento'));
        await waitFor(() => expect(dialog.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull());
        close(dialog);
        await closed();
      });

      it('un interruttore toccato mentre la finestra si chiude non la blocca: riaperta, si chiude', async () => {
        const { dialog } = await openWithPendingFetch();
        fireEvent.click(dialog.getByRole('button', { name: 'Chiudi' }));
        // La finestra sta sfumando ma è ancora nel documento
        await toggleTechnique(dialog);
        await closed();
        fireEvent.click(row());
        const reopened = within(await screen.findByRole('dialog'));
        expect(reopened.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
        fireEvent.click(reopened.getByRole('button', { name: 'Chiudi' }));
        await closed();
      });
    });
  });
});

describe('avviso dei dati mancanti', () => {
  const NOTICE = 'Non è stato possibile leggere tutti i dati: possono mancare gli ultimi pesi e alcune funzioni.';
  const dataNotice = { retrying: false, attempt: 0, onRetry: noop };
  const renderWith = (props) => render(
    <MemoryRouter><ThemeModeProvider>
      <SelectDayPhase activePlan={plan} selectedDayId={1} selectedDay={null}
        onDayChange={noop} onStart={noop} onBack={noop} onGoToPlans={noop} {...props} />
    </ThemeModeProvider></MemoryRouter>,
  );
  beforeEach(() => i18n.changeLanguage('it'));

  it('c\'è quando gli arriva, con «Riprova»', () => {
    renderWith({ dataNotice });
    expect(within(screen.getByText(NOTICE).closest('[role="status"]')).getByRole('button', { name: 'Riprova' })).toBeTruthy();
  });

  it('non c\'è quando non arriva', () => {
    renderWith({});
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('c\'è anche in «Nessuna scheda attiva»: le schede si sono lette, lo storico o l\'account no', () => {
    renderWith({ activePlan: null, dataNotice });
    expect(screen.getByText('Nessuna scheda attiva')).toBeTruthy();
    expect(screen.getByText(NOTICE)).toBeTruthy();
  });

  it('nel ramo dell\'errore che blocca non compare', () => {
    renderWith({ activePlan: null, loadError: new TypeError('rete'), dataNotice, onRetry: noop });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
