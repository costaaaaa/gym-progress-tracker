// Finestra «Bilancieri e dischi» (contenuto): dischi accesi, pesi dei bilancieri, personalizzati, ripristino e salvataggio.
// La fetch è il confine; l'account è un finto che si aggiorna con updateUser, come in AuthContext vero.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import PlateSetupOptions from './PlateSetupOptions';
import usePlateSetupForm from '../../hooks/usePlateSetupForm';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import { json } from '../../test/dom';
import { dialogReflows } from '../../test/dialogWrap';
import { ownRulesOf } from '../../test/containerCss';
import SettingDialog from '../../pages/account/SettingDialog';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));

let settings;
let outcome;
const updated = vi.fn();

beforeEach(async () => {
  await i18n.changeLanguage('it');
  localStorage.setItem('themeMode', 'light');
  outcome = null;
  updated.mockClear();
  settings = (body) => json({ success: true, plate_setup: body.plate_setup, exercise_bars: { 5: 'ez' } });
  vi.stubGlobal('fetch', vi.fn((url, init) => Promise.resolve(settings(JSON.parse(init.body)))));
});
afterEach(() => vi.unstubAllGlobals());

const Form = () => {
  const form = usePlateSetupForm();
  return (
    <>
      <PlateSetupOptions form={form} />
      <button onClick={async () => { outcome = await form.save(); }}>Salva</button>
    </>
  );
};
const Harness = ({ initial }) => {
  const [user, setUser] = useState(initial);
  auth.value = { user, weightUnit: initial.weight_unit ?? 'kg', updateUser: (patch) => { updated(patch); setUser((u) => ({ ...u, ...patch })); } };
  return <ThemeModeProvider><Form /></ThemeModeProvider>;
};
const mount = (user = { id: 1 }) => render(<Harness initial={user} />);
const disc = (name) => screen.getByRole('button', { name });
const field = (name) => screen.getByRole('textbox', { name });
const type = (name, value) => fireEvent.change(field(name), { target: { value } });
const alerts = () => screen.getAllByRole('alert').map((a) => a.textContent).filter(Boolean);
const sentBodies = () => fetch.mock.calls.map(([, init]) => JSON.parse(init.body));
const save = async () => { fireEvent.click(screen.getByRole('button', { name: 'Salva' })); await waitFor(() => expect(outcome).not.toBeNull()); };

describe('struttura', () => {
  it('tre blocchi con un titolo ciascuno: Dischi, Bilancieri, Personalizzati', () => {
    mount();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Dischi', 'Bilancieri', 'Personalizzati']);
  });

  it('i dischi della lista fissa in kg, dal più grande, con quelli attivi premuti', () => {
    mount();
    const buttons = within(screen.getByRole('group', { name: 'Dischi' })).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Disco da 25 kg', 'Disco da 20 kg', 'Disco da 15 kg', 'Disco da 10 kg', 'Disco da 5 kg', 'Disco da 2,5 kg', 'Disco da 2 kg', 'Disco da 1,25 kg', 'Disco da 1 kg', 'Disco da 0,5 kg',
    ]);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'true', 'true', 'true', 'true', 'false', 'true', 'false', 'false']);
    buttons.forEach((b) => expect(parseInt(getComputedStyle(b).minHeight, 10)).toBeGreaterThanOrEqual(44));
  });

  it('in lb: dischi in libbre e pesi propri', () => {
    mount({ id: 1, weight_unit: 'lb' });
    const buttons = within(screen.getByRole('group', { name: 'Dischi' })).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Disco da 55 lb', 'Disco da 45 lb', 'Disco da 35 lb', 'Disco da 25 lb', 'Disco da 10 lb', 'Disco da 5 lb', 'Disco da 2,5 lb', 'Disco da 1,25 lb']);
    expect(field('Peso: Olimpico').value).toBe('45');
    expect(field('Peso: Trap bar').value).toBe('55');
  });

  it('i bilancieri del catalogo con il loro peso, senza «Senza bilanciere»', () => {
    mount();
    expect(screen.getAllByRole('textbox').map((f) => [f.getAttribute('aria-label'), f.value])).toEqual([
      ['Peso: Olimpico', '20'],
      ['Peso: Olimpico leggero', '15'],
      ['Peso: EZ', '10'],
      ['Peso: Trap bar', '25'],
      ['Peso: Multipower', '15'],
    ]);
    expect(screen.queryByText('Senza bilanciere')).toBeNull();
  });

  it('i valori salvati dell\'account si vedono, con la virgola in italiano', () => {
    mount({ id: 1, plate_setup: { kg: { plates: [25, 20, 2], bars: { ez: 12.5 } } } });
    expect(disc('Disco da 25 kg').getAttribute('aria-pressed')).toBe('true');
    expect(disc('Disco da 2 kg').getAttribute('aria-pressed')).toBe('true');
    expect(disc('Disco da 15 kg').getAttribute('aria-pressed')).toBe('false');
    expect(field('Peso: EZ').value).toBe('12,5');
  });

  it('senza personalizzati c\'è solo «Aggiungi bilanciere»', () => {
    mount();
    expect(screen.getByRole('button', { name: 'Aggiungi bilanciere' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: /Bilanciere personalizzato/ })).toBeNull();
  });
});

describe('dischi', () => {
  it('un clic accende o spegne un disco', () => {
    mount();
    fireEvent.click(disc('Disco da 20 kg'));
    expect(disc('Disco da 20 kg').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(disc('Disco da 2 kg'));
    expect(disc('Disco da 2 kg').getAttribute('aria-pressed')).toBe('true');
  });

  it('l\'ultimo disco acceso non si spegne e lo dice', () => {
    mount({ id: 1, plate_setup: { kg: { plates: [20] } } });
    fireEvent.click(disc('Disco da 20 kg'));
    expect(disc('Disco da 20 kg').getAttribute('aria-pressed')).toBe('true');
    expect(alerts()).toEqual(['Tieni acceso almeno un disco.']);
    fireEvent.click(disc('Disco da 15 kg'));
    expect(alerts()).toEqual([]);
  });
});

describe('pesi dei bilancieri', () => {
  it('un peso non valido si segnala accanto al campo e non si salva', async () => {
    mount();
    type('Peso: EZ', '12,3');
    await save();
    expect(outcome).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    const ez = field('Peso: EZ');
    expect(ez.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(ez.getAttribute('aria-describedby')).textContent).toBe('Da 0,25 a 50 kg, a passi di 0,25.');
    expect(document.activeElement).toBe(ez);
  });

  it('l\'errore sparisce quando si riscrive il campo', async () => {
    mount();
    type('Peso: EZ', '60');
    await save();
    expect(field('Peso: EZ').getAttribute('aria-invalid')).toBe('true');
    type('Peso: EZ', '12');
    expect(field('Peso: EZ').getAttribute('aria-invalid')).not.toBe('true');
  });

  it('in lb il tetto è 110', async () => {
    mount({ id: 1, weight_unit: 'lb' });
    type('Peso: Olimpico', '111');
    await save();
    expect(field('Peso: Olimpico').getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field('Peso: Olimpico').getAttribute('aria-describedby')).textContent).toBe('Da 0,25 a 110 lb, a passi di 0,25.');
  });
});

describe('personalizzati', () => {
  it('«Aggiungi bilanciere» apre un gruppo con nome e peso e porta il fuoco sul nome', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    const group = screen.getByRole('group', { name: 'Bilanciere personalizzato: bilanciere nuovo' });
    expect(within(group).getByRole('textbox', { name: 'Nome' })).toBeTruthy();
    expect(document.activeElement).toBe(within(group).getByRole('textbox', { name: 'Nome' }));
    expect(screen.getByRole('button', { name: 'Elimina bilanciere nuovo' })).toBeTruthy();
  });

  it('al massimo 4: dopo il quarto «Aggiungi» non si può più premere', () => {
    mount();
    for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    expect(screen.getAllByRole('group', { name: /Bilanciere personalizzato/ })).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Aggiungi bilanciere' }).disabled).toBe(true);
  });

  it('nome e peso obbligatori: l\'errore sta accanto al campo', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    await save();
    expect(outcome).toBe(false);
    const group = screen.getByRole('group', { name: /Bilanciere personalizzato/ });
    const name = within(group).getByRole('textbox', { name: 'Nome' });
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby')).textContent).toBe('Da 1 a 30 caratteri.');
    expect(within(group).getByRole('textbox', { name: /^Peso: / }).getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(name);
  });

  it('il campo peso si chiama «Peso: » e il nome, intero, per un bilanciere del catalogo e per uno personalizzato', () => {
    mount({ id: 1, plate_setup: { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Bilanciere di casa' }] } });
    expect(field('Peso: Trap bar').value).toBe('25');
    expect(field('Peso: Bilanciere di casa').value).toBe('8');
  });

  it('un bilanciere nuovo senza nome ha un nome accessibile che si legge intero', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    expect(field('Peso: bilanciere nuovo')).toBeTruthy();
  });

  it('un nome oltre 30 caratteri non passa', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    const group = screen.getByRole('group', { name: /Bilanciere personalizzato/ });
    fireEvent.change(within(group).getByRole('textbox', { name: 'Nome' }), { target: { value: 'a'.repeat(31) } });
    fireEvent.change(within(group).getByRole('textbox', { name: /^Peso: / }), { target: { value: '8' } });
    await save();
    expect(outcome).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('si salva con id c1 e peso nell\'unità mostrata', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    const group = screen.getByRole('group', { name: /Bilanciere personalizzato/ });
    fireEvent.change(within(group).getByRole('textbox', { name: 'Nome' }), { target: { value: '  Bilanciere di casa ' } });
    fireEvent.change(within(group).getByRole('textbox', { name: /^Peso: / }), { target: { value: '8,5' } });
    await save();
    expect(outcome).toBe(true);
    expect(sentBodies()).toEqual([{ plate_setup: { kg: { bars: { c1: 8.5 } }, custom: [{ id: 'c1', name: 'Bilanciere di casa' }] } }]);
  });

  it('eliminare toglie il gruppo e il nome nuovo non riusa l\'id', async () => {
    mount({ id: 1, plate_setup: { kg: { bars: { c1: 8, c2: 9 } }, custom: [{ id: 'c1', name: 'Uno' }, { id: 'c2', name: 'Due' }] } });
    fireEvent.click(screen.getByRole('button', { name: 'Elimina Due' }));
    expect(screen.queryByRole('group', { name: /Due/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
    const group = screen.getByRole('group', { name: 'Bilanciere personalizzato: bilanciere nuovo' });
    fireEvent.change(within(group).getByRole('textbox', { name: 'Nome' }), { target: { value: 'Tre' } });
    fireEvent.change(within(group).getByRole('textbox', { name: /^Peso: / }), { target: { value: '7' } });
    await save();
    expect(sentBodies()[0].plate_setup.custom).toEqual([{ id: 'c1', name: 'Uno' }, { id: 'c3', name: 'Tre' }]);
  });

  it('dopo l\'eliminazione il fuoco va su «Aggiungi bilanciere»', () => {
    mount({ id: 1, plate_setup: { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Uno' }] } });
    fireEvent.click(screen.getByRole('button', { name: 'Elimina Uno' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Aggiungi bilanciere' }));
  });

  it('un personalizzato con il peso solo nell\'altra unità si vede convertito, con la nota, e non lo scrive finché non si corregge', async () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    mount({ id: 1, weight_unit: 'lb', plate_setup: setup });
    const group = screen.getByRole('group', { name: 'Bilanciere personalizzato: Casa' });
    const weight = within(group).getByRole('textbox', { name: /^Peso: / });
    expect(weight.value).toBe('17,75');
    expect(document.getElementById(weight.getAttribute('aria-describedby')).textContent).toBe('Convertito da kg. Correggilo se serve.');
    await save();
    expect(sentBodies()).toEqual([{ plate_setup: setup }]);
  });

  it('nome a tutta larghezza; nota di conversione ed errore del peso fuori dal campo, legati a lui, nel gruppo', async () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    mount({ id: 1, weight_unit: 'lb', plate_setup: setup });
    const group = screen.getByRole('group', { name: 'Bilanciere personalizzato: Casa' });
    expect(within(group).getByRole('textbox', { name: 'Nome' }).closest('.MuiTextField-root').classList.contains('MuiFormControl-fullWidth')).toBe(true);
    const weight = within(group).getByRole('textbox', { name: /^Peso: / });
    const note = document.getElementById(weight.getAttribute('aria-describedby'));
    expect(note.textContent).toBe('Convertito da kg. Correggilo se serve.');
    expect(group.contains(note)).toBe(true);
    expect(weight.closest('.MuiTextField-root').contains(note)).toBe(false);
    fireEvent.change(weight, { target: { value: '999' } });
    await save();
    const error = document.getElementById(weight.getAttribute('aria-describedby'));
    expect(error.textContent).toBe('Da 0,25 a 110 lb, a passi di 0,25.');
    expect(group.contains(error)).toBe(true);
    expect(weight.closest('.MuiTextField-root').contains(error)).toBe(false);
    expect(weight.getAttribute('aria-invalid')).toBe('true');
  });

  it('corretto il peso, la nota sparisce e il peso si scrive in lb', async () => {
    const setup = { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] };
    mount({ id: 1, weight_unit: 'lb', plate_setup: setup });
    const weight = within(screen.getByRole('group', { name: 'Bilanciere personalizzato: Casa' })).getByRole('textbox', { name: /^Peso: / });
    fireEvent.change(weight, { target: { value: '18' } });
    expect(weight.getAttribute('aria-describedby')).toBeNull();
    await save();
    expect(sentBodies()).toEqual([{ plate_setup: { kg: { bars: { c1: 8 } }, lb: { bars: { c1: 18 } }, custom: [{ id: 'c1', name: 'Casa' }] } }]);
  });
});

describe('ripristina predefiniti', () => {
  it('riporta dischi e pesi del catalogo a quelli iniziali e lascia i personalizzati', async () => {
    mount({ id: 1, plate_setup: { kg: { plates: [25, 2], bars: { ez: 12, c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] } });
    fireEvent.click(screen.getByRole('button', { name: 'Ripristina predefiniti' }));
    expect(disc('Disco da 25 kg').getAttribute('aria-pressed')).toBe('false');
    expect(disc('Disco da 20 kg').getAttribute('aria-pressed')).toBe('true');
    expect(field('Peso: EZ').value).toBe('10');
    expect(screen.getByRole('group', { name: 'Bilanciere personalizzato: Casa' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Dischi e pesi dei bilancieri riportati ai valori iniziali. Salva per confermare.');
    await save();
    expect(sentBodies()).toEqual([{ plate_setup: { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Casa' }] } }]);
  });

  it('riporta tutto in lb senza toccare i kg', async () => {
    const setup = { kg: { plates: [20], bars: { ez: 12 } }, lb: { plates: [45, 10], bars: { ez: 30 } } };
    mount({ id: 1, weight_unit: 'lb', plate_setup: setup });
    fireEvent.click(screen.getByRole('button', { name: 'Ripristina predefiniti' }));
    await save();
    expect(sentBodies()).toEqual([{ plate_setup: { kg: setup.kg } }]);
  });
});

describe('salvataggio', () => {
  it('tutto predefinito manda null', async () => {
    mount({ id: 1, plate_setup: { kg: { plates: [20] } } });
    fireEvent.click(screen.getByRole('button', { name: 'Ripristina predefiniti' }));
    await save();
    expect(sentBodies()).toEqual([{ plate_setup: null }]);
  });

  it('a salvataggio riuscito l\'account riceve plate_setup ed exercise_bars del server', async () => {
    mount();
    fireEvent.click(disc('Disco da 2 kg'));
    await save();
    expect(outcome).toBe(true);
    expect(updated).toHaveBeenCalledWith({ plate_setup: { kg: { plates: [20, 15, 10, 5, 2.5, 2, 1.25] } }, exercise_bars: { 5: 'ez' } });
  });

  it('un salvataggio fallito si vede e non perde quello che l\'utente ha scritto', async () => {
    settings = () => json({ success: false, message: 'no' }, 500);
    mount();
    type('Peso: EZ', '12,5');
    fireEvent.click(disc('Disco da 2 kg'));
    await save();
    expect(outcome).toBe(false);
    expect(alerts()).toEqual(['Errore nel salvataggio. Quello che hai scritto è ancora qui: riprova.']);
    expect(field('Peso: EZ').value).toBe('12,5');
    expect(disc('Disco da 2 kg').getAttribute('aria-pressed')).toBe('true');
    expect(updated).not.toHaveBeenCalled();
  });

  it('l\'errore di un salvataggio precedente sparisce quando «Salva» si ferma su un campo non valido', async () => {
    settings = () => json({ success: false, message: 'no' }, 500);
    mount();
    fireEvent.click(disc('Disco da 2 kg'));
    await save();
    expect(alerts()).toEqual(['Errore nel salvataggio. Quello che hai scritto è ancora qui: riprova.']);
    type('Peso: EZ', '99');
    outcome = null;
    await save();
    expect(outcome).toBe(false);
    expect(screen.getByText('Da 0,25 a 50 kg, a passi di 0,25.')).toBeTruthy();
    expect(alerts()).toEqual([]);
  });

  it('una risposta senza plate_setup vale un errore', async () => {
    settings = () => json({ success: true });
    mount();
    fireEvent.click(disc('Disco da 2 kg'));
    await save();
    expect(outcome).toBe(false);
    expect(updated).not.toHaveBeenCalled();
  });

  it('la rete che cade vale un errore', async () => {
    fetch.mockImplementation(() => Promise.reject(new Error('rete')));
    mount();
    fireEvent.click(disc('Disco da 2 kg'));
    await save();
    expect(outcome).toBe(false);
  });
});

describe('inglese', () => {
  it('titoli, nomi dei bilancieri e virgola', async () => {
    await i18n.changeLanguage('en');
    mount({ id: 1, plate_setup: { kg: { bars: { ez: 12.5 } } } });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Plates', 'Bars', 'Custom']);
    expect(field('Weight: Light Olympic').value).toBe('15');
    expect(field('Weight: EZ').value).toBe('12.5');
    expect(field('Weight: Smith machine')).toBeTruthy();
    expect(field('Weight: Trap bar').value).toBe('25');
    expect(screen.getByRole('button', { name: '20 kg plate' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restore defaults' })).toBeTruthy();
  });
});

// Testo al 200% e 320 px: jsdom non fa il layout, si controlla il CSS scritto (la prova vera è la misura in browser)
describe('testo grande e schermi stretti', () => {
  const Dialog = () => {
    const form = usePlateSetupForm();
    return <SettingDialog open title="Bilancieri e dischi" onClose={() => {}} onSave={() => {}}><PlateSetupOptions form={form} /></SettingDialog>;
  };
  const Wrapper = () => {
    auth.value = { user: { id: 1, plate_setup: { kg: { bars: { c1: 8 } }, custom: [{ id: 'c1', name: 'Bilanciere con un nome lungo' }] } }, weightUnit: 'kg', updateUser: () => {} };
    return <ThemeModeProvider><Dialog /></ThemeModeProvider>;
  };

  it('il minimo delle colonne è min(…, 100%) su tutte e due le griglie', () => {
    render(<Wrapper />);
    expect(dialogReflows({ grown: true })).toBe(true);
    const discs = screen.getByRole('group', { name: 'Dischi' });
    expect(ownRulesOf(discs)).toMatch(/grid-template-columns:repeat\(auto-fill, minmax\(min\(5\.5rem, 100%\), 1fr\)\)/);
    const bars = field('Peso: Olimpico').closest('.MuiTextField-root').parentElement.parentElement;
    expect(ownRulesOf(bars)).toMatch(/grid-template-columns:repeat\(auto-fill, minmax\(min\(9rem, 100%\), 1fr\)\)/);
    expect(getComputedStyle(screen.getByRole('dialog')).overflowWrap).toBe('anywhere');
  });

  it('la riga «peso + Elimina» va a capo e «Elimina» sta in basso, sulla linea del riquadro del campo', () => {
    render(<Wrapper />);
    const row = field('Peso: Bilanciere con un nome lungo').closest('.MuiTextField-root').parentElement;
    expect(row).toBe(screen.getByRole('button', { name: 'Elimina Bilanciere con un nome lungo' }).parentElement);
    expect(ownRulesOf(row)).toMatch(/flex-wrap:wrap/);
    expect(ownRulesOf(row)).toMatch(/align-items:flex-end/);
  });

  it('il valore di un disco non va mai a capo', () => {
    render(<Wrapper />);
    screen.getAllByRole('button', { name: /^Disco da / }).forEach((b) => expect(ownRulesOf(b)).toMatch(/white-space:nowrap/));
  });

  it.each(['light', 'dark'])('un disco spento ha il testo del colore principale, come uno acceso (tema %s)', (mode) => {
    localStorage.setItem('themeMode', mode);
    render(<Wrapper />);
    const off = disc('Disco da 25 kg');
    const on = disc('Disco da 20 kg');
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(getComputedStyle(off).color).toBe(getComputedStyle(on).color);
  });

  it('«Aggiungi bilanciere» e «Ripristina predefiniti» tengono il testo a sinistra quando vanno a capo', () => {
    render(<Wrapper />);
    ['Aggiungi bilanciere', 'Ripristina predefiniti'].forEach((name) => {
      expect(ownRulesOf(screen.getByRole('button', { name }))).toMatch(/text-align:left/);
    });
  });

  it('«Aggiungi bilanciere» e «Ripristina predefiniti» non sono mai più larghi del contenuto e spezzano una parola che non ci sta', () => {
    render(<Wrapper />);
    ['Aggiungi bilanciere', 'Ripristina predefiniti'].forEach((name) => {
      const rules = ownRulesOf(screen.getByRole('button', { name }));
      expect(rules).toMatch(/max-width:100%/);
      expect(rules).toMatch(/min-width:0/);
      expect(rules).toMatch(/overflow-wrap:anywhere/);
    });
  });
});
