// Editor delle serie pianificate: compatto (serie, riscaldamento, ripetizioni, tecnica sull'ultima)
// o per serie ("Serie diverse"). Emette planned_sets, oppure null finché c'è un errore.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PlannedSetsEditor from './PlannedSetsEditor';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { buildPlannedSets, fromCompact } from '../utils/plannedSets';
import { DROP, normal, failure } from '../test/plannedSets';
import { ownRulesOf, isInlineContainer, containerRulesOf } from '../test/containerCss';

const setup = (value = null) => {
  const onChange = vi.fn();
  render(<PlannedSetsEditor value={value} onChange={onChange} />);
  const last = () => onChange.mock.calls.at(-1)[0];
  return { onChange, last };
};
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (name, option) => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name }));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: option }));
};
const switchDiverse = () => screen.getByLabelText('Serie diverse');
// Una riga della forma lista: gruppo "Serie N" con campo, cedimento, tecnica e pulsante per toglierla
const rowOf = (n) => within(screen.getByRole('group', { name: `Serie ${n}` }));
const typeRow = (n, value) => fireEvent.change(rowOf(n).getByRole('textbox'), { target: { value } });
const rowValue = (n) => rowOf(n).getByRole('textbox').value;
const chooseInRow = (n, option) => {
  fireEvent.mouseDown(rowOf(n).getByRole('combobox'));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: option }));
};

describe('PlannedSetsEditor · forma compatta', () => {
  it('serie, riscaldamento, ripetizioni e tecnica danno le planned_sets, con la tecnica sull\'ultima', () => {
    const { last } = setup();
    type('Serie', '3');
    type('Riscaldamento', '2');
    type('Ripetizioni', '8-10');
    choose(/Tecnica/, 'Drop set (stripping)');

    expect(last()).toEqual(fromCompact({
      warmups: 2, sets: 3, target: { reps_min: 8, reps_max: 10, to_failure: false }, technique: DROP,
    }));
  });

  it('sotto il select dice che la tecnica si applica all\'ultima serie', () => {
    setup();
    expect(screen.getByText('Si applica all\'ultima serie')).toBeTruthy();
  });

  it('esercizio nuovo: finché mancano serie e ripetizioni emette null', () => {
    const { last } = setup();
    expect(last()).toBeNull();
  });

  it('"A cedimento": il campo diventa "Minimo" e il minimo si può lasciare vuoto', () => {
    const { last } = setup();
    type('Serie', '2');
    type('Ripetizioni', '8');
    fireEvent.click(screen.getByRole('checkbox', { name: 'A cedimento' }));

    expect(screen.queryByLabelText('Ripetizioni')).toBeNull();
    expect(last()).toEqual(buildPlannedSets(0, [failure(), failure()]));
    type('Minimo', '6');
    expect(last()).toEqual(buildPlannedSets(0, [failure(6), failure(6)]));
  });

  it('si apre sui valori di un esercizio esistente compattabile', () => {
    setup(buildPlannedSets(1, [normal(8, 10), normal(8, 10), normal(8, 10, DROP)]));
    expect(screen.getByLabelText('Serie').value).toBe('3');
    expect(screen.getByLabelText('Riscaldamento').value).toBe('1');
    expect(screen.getByLabelText('Ripetizioni').value).toBe('8-10');
    expect(screen.queryByRole('group', { name: 'Serie 1' })).toBeNull();
  });
});

describe('PlannedSetsEditor · errori', () => {
  it('ripetizioni non valide: messaggio sul campo e null', () => {
    const { last } = setup();
    type('Serie', '3');
    type('Ripetizioni', '10-8');

    expect(screen.getByText(/numero \(8\) o un intervallo/)).toBeTruthy();
    expect(screen.getByLabelText('Ripetizioni').getAttribute('aria-invalid')).toBe('true');
    expect(last()).toBeNull();
  });

  it('serie fuori da 1-20 e riscaldamento fuori da 0-10: messaggio sul campo e null', () => {
    const { last } = setup();
    type('Ripetizioni', '8');
    type('Serie', '21');
    type('Riscaldamento', '11');

    expect(screen.getByLabelText('Serie').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Riscaldamento').getAttribute('aria-invalid')).toBe('true');
    expect(last()).toBeNull();
    type('Serie', '20');
    type('Riscaldamento', '10');
    expect(last()).toHaveLength(30);
  });

  it('correggendo il valore l\'errore sparisce', () => {
    const { last } = setup();
    type('Serie', '3');
    type('Ripetizioni', 'abc');
    type('Ripetizioni', '12');

    expect(screen.getByLabelText('Ripetizioni').getAttribute('aria-invalid')).toBe('false');
    expect(last()).toEqual(fromCompact({ warmups: 0, sets: 3, target: { reps_min: 12, reps_max: 12, to_failure: false }, technique: '' }));
  });
});

describe('PlannedSetsEditor · serie diverse', () => {
  it('accendendo l\'interruttore le righe partono dai valori della forma compatta', () => {
    const { last } = setup(fromCompact({ warmups: 1, sets: 3, target: { reps_min: 8, reps_max: 10, to_failure: false }, technique: DROP }));
    fireEvent.click(switchDiverse());

    expect([1, 2, 3].map(rowValue)).toEqual(['8-10', '8-10', '8-10']);
    expect(screen.getByLabelText('Riscaldamento').value).toBe('1');
    expect(last()).toEqual(fromCompact({ warmups: 1, sets: 3, target: { reps_min: 8, reps_max: 10, to_failure: false }, technique: DROP }));
  });

  it('si può cambiare il target di una serie, metterla a cedimento e dare una tecnica a una sola', () => {
    const { last } = setup(fromCompact({ warmups: 0, sets: 3, target: { reps_min: 8, reps_max: 8, to_failure: false }, technique: '' }));
    fireEvent.click(switchDiverse());
    typeRow(1, '12');
    typeRow(2, '10');
    fireEvent.click(rowOf(3).getByRole('checkbox', { name: 'A cedimento' }));
    typeRow(3, '6');
    chooseInRow(3, 'Drop set (stripping)');

    expect(last()).toEqual(buildPlannedSets(0, [normal(12, 12), normal(10, 10), failure(6, DROP)]));
  });

  it('"Aggiungi serie" copia il target dell\'ultima, senza tecnica; fino a 20', () => {
    const { last } = setup(buildPlannedSets(0, [normal(12, 12), failure(6, DROP)]));
    fireEvent.click(screen.getByRole('button', { name: 'Aggiungi serie' }));

    expect(last()).toEqual(buildPlannedSets(0, [normal(12, 12), failure(6, DROP), failure(6)]));
    for (let i = 3; i < 20; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Aggiungi serie' }));
    expect(last()).toHaveLength(20);
    expect(screen.queryByRole('button', { name: 'Aggiungi serie' })).toBeNull();
  });

  it('si toglie una serie; con una sola allenante il pulsante è disabilitato', () => {
    const { last } = setup(buildPlannedSets(0, [normal(12, 12), normal(10, 10)]));
    fireEvent.click(rowOf(1).getByRole('button', { name: 'Togli la serie' }));

    expect(last()).toEqual(buildPlannedSets(0, [normal(10, 10)]));
    expect(rowOf(1).getByRole('button', { name: 'Togli la serie' }).disabled).toBe(true);
  });

  it('un errore in una riga: messaggio su quella riga e null', () => {
    const { last } = setup(buildPlannedSets(0, [normal(12, 12), normal(10, 10)]));
    typeRow(2, 'x');

    expect(rowOf(2).getByRole('textbox').getAttribute('aria-invalid')).toBe('true');
    expect(rowOf(1).getByRole('textbox').getAttribute('aria-invalid')).toBe('false');
    expect(last()).toBeNull();
  });

  it('si apre in forma lista su un esercizio con target diversi', () => {
    setup(buildPlannedSets(0, [normal(12, 12), normal(10, 10), failure(6)]));

    expect(switchDiverse().checked).toBe(true);
    expect(rowValue(1)).toBe('12');
    expect(rowValue(3)).toBe('6');
    expect(screen.queryByLabelText('Ripetizioni')).toBeNull();
  });

  it('l\'interruttore non si spegne finché le serie sono diverse, e spiega perché', () => {
    setup(buildPlannedSets(0, [normal(12, 12), normal(10, 10)]));

    expect(switchDiverse().disabled).toBe(true);
    expect(screen.getByText(/stesso target e al massimo una tecnica sull'ultima/)).toBeTruthy();
  });

  it('una tecnica non sull\'ultima impedisce di tornare alla forma compatta', () => {
    setup(buildPlannedSets(0, [normal(8, 8, DROP), normal(8, 8)]));
    expect(switchDiverse().disabled).toBe(true);
  });

  it('la tecnica vuota si vede in grigio, come le altre voci vuote del tema', () => {
    render(<ThemeModeProvider><PlannedSetsEditor value={null} onChange={() => {}} /></ThemeModeProvider>);
    fireEvent.click(switchDiverse());
    const display = rowOf(1).getByText('Nessuna (normale)');
    expect(getComputedStyle(display.closest('em')).color).toBe('rgb(107, 102, 99)');
  });

  it('con serie di nuovo uguali l\'interruttore si spegne e torna la forma compatta', () => {
    const { last } = setup(buildPlannedSets(1, [normal(12, 12), normal(10, 10)]));
    typeRow(2, '12');
    expect(switchDiverse().disabled).toBe(false);
    fireEvent.click(switchDiverse());

    expect(screen.getByLabelText('Serie').value).toBe('2');
    expect(screen.getByLabelText('Ripetizioni').value).toBe('12');
    expect(last()).toEqual(buildPlannedSets(1, [normal(12, 12), normal(12, 12)]));
  });

  it('con una riga non valida l\'interruttore non si spegne', () => {
    setup(buildPlannedSets(0, [normal(8, 8), normal(8, 8)]));
    fireEvent.click(switchDiverse());
    typeRow(2, 'x');
    expect(switchDiverse().disabled).toBe(true);
  });
});

describe('PlannedSetsEditor · tecniche offerte', () => {
  const openList = (name) => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name }));
    return within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent);
  };

  it('la tendina offre «nessuna» e le sole quattro tecniche', () => {
    setup();
    expect(openList(/Tecnica/)).toEqual(['Nessuna (normale)', 'Drop set (stripping)', 'Rest pause', 'Myo-reps', 'Negative']);
  });

  it('una scheda vecchia con una tecnica tolta la mostra e la offre finché non si cambia', () => {
    const { last } = setup(buildPlannedSets(0, [normal(8, 8), normal(8, 8, 'Super Set')]));
    const technique = () => screen.getByRole('combobox', { name: /Tecnica/ });
    expect(technique().textContent).toBe('Super set');
    expect(last()).toEqual(buildPlannedSets(0, [normal(8, 8), normal(8, 8, 'Super Set')]));
    expect(openList(/Tecnica/)).toEqual(['Nessuna (normale)', 'Drop set (stripping)', 'Rest pause', 'Myo-reps', 'Negative', 'Super set']);
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Rest pause' }));

    expect(technique().textContent).toBe('Rest pause');
    expect(openList(/Tecnica/)).not.toContain('Super set');
  });

  it('nella forma per serie la tecnica tolta di una riga si mostra e si offre in quella riga', () => {
    setup(buildPlannedSets(0, [normal(8, 8, 'Super Set'), normal(6, 6)]));
    expect(rowOf(1).getByRole('combobox').textContent).toBe('Super set');
    fireEvent.mouseDown(rowOf(1).getByRole('combobox'));
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toContain('Super set');
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Negative' }));
    fireEvent.mouseDown(rowOf(1).getByRole('combobox'));
    expect(within(screen.getByRole('listbox')).queryByRole('option', { name: 'Super set' })).toBeNull();
  });
});

// Testo al 200% (WCAG 1.4.4): con le etichette e «A cedimento» ingranditi i campi non stanno più affiancati e vanno a capo.
// jsdom non fa il layout: si controlla il CSS scritto (la base dei campi è in rem, quindi segue il testo della radice)
describe('PlannedSetsEditor · testo al 200%', () => {
  const rowOfField = (label) => screen.getByLabelText(label).closest('.MuiTextField-root').parentElement;

  // «Riscaldamento» è largo 102 px a 100% (6,4 rem): ogni campo ne ha 6,5 di base, quindi la riga sta affiancata da 13,8 rem di
  // colonna (da 336 px di finestra a 100%) e sotto, o con il testo ingrandito, il secondo campo scende a tutta larghezza
  it('«Serie» e «Riscaldamento» stanno affiancati finché la parola «Riscaldamento» sta intera, poi vanno a capo con una base in rem', () => {
    setup();
    const row = rowOfField('Serie');
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    expect(row.contains(screen.getByLabelText('Riscaldamento'))).toBe(true);
    const field = screen.getByLabelText('Serie').closest('.MuiTextField-root');
    expect(ownRulesOf(field)).toContain('flex:1 1 6.5rem');
    expect(ownRulesOf(field)).toContain('min-width:0');
    expect(ownRulesOf(screen.getByLabelText('Riscaldamento').closest('.MuiTextField-root'))).toContain('flex:1 1 6.5rem');
  });

  it('nella forma per serie il campo e «A cedimento» vanno a capo, e l\'etichetta si spezza invece di uscire', () => {
    setup();
    fireEvent.click(switchDiverse());
    const row = rowOf(1).getByRole('textbox').closest('.MuiTextField-root').parentElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    // «Minimo» è largo 52 px (3,3 rem): con meno di 3,5 rem il campo scende sopra «A cedimento» invece di tagliare la parola
    expect(ownRulesOf(rowOf(1).getByRole('textbox').closest('.MuiTextField-root'))).toContain('flex:1 1 3.5rem');
    const label = rowOf(1).getByLabelText('A cedimento').closest('label');
    expect(getComputedStyle(label).whiteSpace).toBe('normal');
  });

  // Con il campo sopra «A cedimento» lo spaziatore invisibile (alto come l'etichetta del campo) lascerebbe un vuoto: sotto 12,4 rem di
  // riga (campo 3,5 rem + 8 px + «A cedimento» non ci stanno) sparisce. La riga è il contenitore della query.
  it('nella forma per serie lo spaziatore sopra «A cedimento» sparisce quando il campo e la casella vanno su due righe', () => {
    setup();
    fireEvent.click(switchDiverse());
    const spacer = rowOf(1).getByRole('textbox').closest('.MuiTextField-root').parentElement.querySelector('span.MuiInputLabel-root');
    expect(isInlineContainer(spacer.parentElement.parentElement)).toBe(true);
    const rules = containerRulesOf(spacer);
    expect(rules.map((r) => r.query)).toEqual(['(max-width: 12.4rem)']);
    expect(rules[0].body).toMatch(/display:none/);
    expect(ownRulesOf(spacer)).toMatch(/visibility:hidden/);
  });
});
