// Le finestre dell'area admin con una scelta (nuovo/modifica esercizio, rinomina gruppo, azione su una segnalazione): la X «Chiudi» in
// testata vale «Annulla», è bloccata mentre il salvataggio in corso spegne «Annulla», e i pulsanti in fondo restano. Le finestre sono
// interne alle sezioni, quindi non c'è un `onClose` da spiare: si guarda se la finestra si chiude davvero.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { expectXInHeader, expectXBlocked, expectDialogStillOpenAfterFade, closeX, DISMISS_GESTURES } from '../../test/closeX';
import { json } from '../../test/dom';
import AdminExercises from './AdminExercises';
import AdminGroups from './AdminGroups';
import AdminReports from './AdminReports';

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const dialogEl = () => screen.getByRole('dialog');
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const click = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await flush(); };

// La lettura risponde subito con `list`; ogni scrittura resta in sospeso finché il test non chiama `endSave()`, che la fa rifiutare
let endSave;
const stubServer = (list) => vi.stubGlobal('fetch', vi.fn((_url, init) => (init?.method === 'POST'
  ? new Promise((resolve) => { endSave = () => resolve(json({ success: false, message: 'Non riuscito.' }, 400)); })
  : Promise.resolve(json({ success: true, ...list })))));
afterEach(() => vi.unstubAllGlobals());

const REPORT = { id: 11, target: 'group_name', target_label: 'Palestra Rossi', group_name: 'Palestra Rossi', reporter: 'luca', created_at: '2026-12-01T10:00:00Z', reason: 'Nome offensivo' };
const GROUP = { id: 3, name: 'Palestra Rossi', name_locked: false, owner: 'luca', members_count: 4, created_at: '2026-10-01T10:00:00Z' };

// nome, titolo della finestra, pulsanti in fondo, come si apre, come si riempie, pulsante che salva
const CASES = [
  {
    name: 'nuovo esercizio ufficiale', title: 'Nuovo esercizio ufficiale', footer: ['Annulla', 'Salva'], save: 'Salva',
    list: { exercises: [], muscle_groups: ['petto', 'gambe'], equipment: [] },
    open: async () => { render(<AdminExercises />); await flush(); await click('Nuovo esercizio'); },
    fill: () => {
      fireEvent.change(screen.getByLabelText(/^Nome\s*\*?$/), { target: { value: 'Croci ai cavi' } });
      fireEvent.mouseDown(within(dialogEl()).getByRole('combobox', { name: /^Gruppo muscolare/ }));
      fireEvent.click(screen.getByRole('option', { name: 'Petto' }));
    },
  },
  {
    name: 'rinomina gruppo', title: 'Rinomina il gruppo', footer: ['Annulla', 'Rinomina'], save: 'Rinomina',
    list: { groups: [GROUP] },
    open: async () => {
      render(<AdminGroups />);
      fireEvent.change(screen.getByPlaceholderText('Id o nome del gruppo'), { target: { value: 'rossi' } });
      await click('Cerca');
      await click('Rinomina');
    },
    fill: () => fireEvent.change(screen.getByLabelText(/^Motivazione/), { target: { value: 'Su richiesta del proprietario' } }),
  },
  {
    name: 'azione su una segnalazione', title: 'Accogli la segnalazione', footer: ['Annulla', 'Accogli'], save: 'Accogli',
    list: { reports: [REPORT] },
    open: async () => { render(<AdminReports />); await flush(); await click('Accogli'); },
    fill: () => fireEvent.change(screen.getByLabelText(/^Motivazione/), { target: { value: 'Già sistemato a mano' } }),
  },
];

describe.each(CASES)('$name', ({ title, footer, save, list, open, fill }) => {
  const prepare = async () => { stubServer(list); await open(); };

  it('la X «Chiudi» è in testata, il titolo resta il nome della finestra e i pulsanti in fondo restano', async () => {
    await prepare();
    expectXInHeader(dialogEl(), footer);
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  });

  it('«Annulla» chiude la finestra', async () => {
    await prepare();
    fireEvent.click(within(dialogEl()).getByRole('button', { name: 'Annulla' }));
    await gone();
  });

  it('la X chiude la finestra', async () => {
    await prepare();
    fireEvent.click(closeX(dialogEl()));
    await gone();
  });

  // Salva con una richiesta che non risponde: «Annulla» si spegne
  const startSaving = async () => {
    await prepare();
    fill();
    fireEvent.click(within(dialogEl()).getByRole('button', { name: save }));
    await waitFor(() => expect(within(dialogEl()).getByRole('button', { name: 'Annulla' }).disabled).toBe(true));
    return { end: () => act(async () => { endSave(); }) };
  };

  it('con il salvataggio in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', async () => {
    await startSaving();
    expectXBlocked(dialogEl());
    await expectDialogStillOpenAfterFade();
  });

  it.each(DISMISS_GESTURES)('con il salvataggio in corso %s non chiude; a richiesta finita chiude di nuovo', async (_route, dismiss) => {
    const { end } = await startSaving();
    dismiss(dialogEl());
    await expectDialogStillOpenAfterFade();
    await end();
    await waitFor(() => expect(within(dialogEl()).getByRole('button', { name: 'Annulla' }).disabled).toBe(false));
    dismiss(dialogEl());
    await gone();
  });
});
