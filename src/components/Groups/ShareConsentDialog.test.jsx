// Consenso all'ingresso in un gruppo: lo username si vede sempre, il resto sono le quattro opzioni dell'account (si
// salvano subito, valgono per tutti i gruppi). La fetch è il confine; lo stato dell'account è un finto.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import ShareConsentDialog from './ShareConsentDialog';
import { json } from '../../test/dom';
import { dialogReflows } from '../../test/dialogWrap';
import { closeX, expectXInHeader, expectXActsLikeCancel, expectXBlocked, DISMISS_GESTURES } from '../../test/closeX';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

const ALL = { workouts: true, volume: true, streak: true, level: true };
let settings;
const onConfirm = vi.fn();

beforeEach(() => {
  onConfirm.mockClear();
  settings = (body) => json({ success: true, group_visibility: { ...ALL, ...body.group_visibility } });
  vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(settings(JSON.parse(init.body)))));
});
afterEach(() => vi.unstubAllGlobals());

const Harness = ({ initial }) => {
  const [user, setUser] = useState(initial);
  auth.value = { user, updateUser: (patch) => setUser((u) => ({ ...u, ...patch })) };
  return <ShareConsentDialog open groupName="G" username="u" loading={false} onClose={() => {}} onConfirm={onConfirm} />;
};
const mount = (user = { id: 1, modules: { levels: true } }) => render(<Harness initial={user} />);
const sw = (name) => screen.getByRole('switch', { name });

describe('consenso all\'ingresso in un gruppo', () => {
  it('lo username si vede sempre; le quattro opzioni partono nello stato dell\'account (nuovo: tutte mostrate)', () => {
    mount();
    expect(screen.getByText('il tuo username (u)')).toBeTruthy();
    expect(screen.getAllByRole('switch').map((s) => s.getAttribute('aria-label')))
      .toEqual(['Allenamenti della settimana', 'Volume', 'Streak', 'Livello']);
    screen.getAllByRole('switch').forEach((s) => expect(s.checked).toBe(true));
    expect(screen.getByText('Se non mostri un dato, non vedi quello degli altri membri.')).toBeTruthy();
  });

  it('rispecchia le scelte già fatte e le dipendenze (livelli non attivo: streak e livello non modificabili)', () => {
    mount({ id: 1, modules: { levels: false }, group_visibility: { ...ALL, volume: false } });
    expect(sw('Volume').checked).toBe(false);
    expect(sw('Streak').disabled).toBe(true);
    expect(sw('Livello').disabled).toBe(true);
  });

  it('dice che vale per tutti i gruppi e la frase del consenso è quella nuova', () => {
    mount();
    expect(screen.getByText('Vale per tutti i tuoi gruppi; puoi cambiarlo dall\'account.')).toBeTruthy();
    expect(screen.getByLabelText('Accetto che i membri del gruppo vedano il mio username e i dati che scelgo di mostrare')).toBeTruthy();
  });

  it('un cambio si salva subito sull\'account e lo annuncia', async () => {
    mount();
    fireEvent.click(sw('Volume'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Volume: non mostro'));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ group_visibility: { volume: false } });
    expect(sw('Volume').checked).toBe(false);
  });

  it('errore di salvataggio: visibile nella finestra, l\'interruttore torna com\'era e l\'ingresso resta possibile', async () => {
    settings = () => json({ success: false }, 500);
    mount();
    fireEvent.click(sw('Livello'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Errore nel salvataggio/));
    expect(sw('Livello').checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Entra nel gruppo' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('testo al 200%', () => {
  it('il testo si spezza e i pulsanti vanno a capo con la finestra stretta', () => {
    mount();
    expect(dialogReflows({ grown: true })).toBe(true);
  });
});

describe('la X «Chiudi» in testata', () => {
  const user = { id: 1, modules: { levels: true } };
  const show = (loading = false) => {
    const onClose = vi.fn();
    auth.value = { user, updateUser: () => {} };
    const element = (isLoading) => <ShareConsentDialog open groupName="G" username="u" loading={isLoading} onClose={onClose} onConfirm={onConfirm} />;
    const { rerender } = render(element(loading));
    return { onClose, setLoading: (isLoading) => rerender(element(isLoading)) };
  };
  const dialogEl = () => screen.getByRole('dialog');

  it('è in testata, i pulsanti in fondo restano e il titolo è il nome della finestra', () => {
    show();
    expectXInHeader(dialogEl(), ['Annulla', 'Entra nel gruppo']);
    expect(screen.getByRole('dialog', { name: 'Entra in «G»' })).toBeTruthy();
  });

  it('chiude come «Annulla»', () => {
    const { onClose } = show();
    expectXActsLikeCancel(dialogEl(), 'Annulla', onClose);
  });

  // La spunta «Accetto…» è dello stato interno: chiudere con la X la azzera come «Annulla» (se la X fosse sull'`onClose` della
  // finestra, senza passare da `close`, alla riapertura la spunta resterebbe).
  it.each([['la X', () => closeX(dialogEl())], ['«Annulla»', () => screen.getByRole('button', { name: 'Annulla' })]])(
    'chiusa con %s e riaperta, la spunta «Accetto…» è vuota',
    (_name, control) => {
      const onClose = vi.fn();
      auth.value = { user, updateUser: () => {} };
      const element = (open) => <ShareConsentDialog open={open} groupName="G" username="u" loading={false} onClose={onClose} onConfirm={onConfirm} />;
      const { rerender } = render(element(true));
      fireEvent.click(screen.getByRole('checkbox'));
      expect(screen.getByRole('checkbox').checked).toBe(true);
      fireEvent.click(control());
      expect(onClose).toHaveBeenCalledTimes(1);
      rerender(element(false));
      rerender(element(true));
      expect(screen.getByRole('checkbox').checked).toBe(false);
    },
  );

  it('con l\'ingresso in corso la X è aria-disabled e non chiude, come «Annulla» che è spento', () => {
    const { onClose } = show(true);
    expect(screen.getByRole('button', { name: 'Annulla' }).disabled).toBe(true);
    expectXBlocked(dialogEl(), onClose);
  });

  it.each(DISMISS_GESTURES)('con l\'ingresso in corso %s non chiude; a richiesta finita chiude di nuovo', (_route, dismiss) => {
    const { onClose, setLoading } = show(true);
    dismiss(dialogEl());
    expect(onClose).not.toHaveBeenCalled();
    setLoading(false);
    dismiss(dialogEl());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
