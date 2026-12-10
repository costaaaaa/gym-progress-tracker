// Editor delle serie pianificate: compatto (serie, riscaldamento, ripetizioni, tecnica sull'ultima)
// o per serie ("Serie diverse"). Emette planned_sets, oppure null finché c'è un errore.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import PlannedSetsEditor from './PlannedSetsEditor';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { buildPlannedSets, fromCompact } from '../utils/plannedSets';
import { DROP, normal, failure } from '../test/plannedSets';
import i18n from '../i18n';
import { ownRulesOf } from '../test/containerCss';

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
// jsdom non fa il layout: si controlla la struttura che produce la larghezza (FieldFitToText: lì c'è il come) e, con le misure
// simulate, la scelta dello spaziatore; la prova vera è la misura in browser
describe('PlannedSetsEditor · testo al 200%', () => {
  const cellOf = (label) => screen.getByLabelText(label).closest('.MuiFormControl-root').parentElement;
  const rulerOf = (cell) => cell.querySelector(':scope > [aria-hidden="true"]');
  const expectFitCell = (label) => {
    const cell = cellOf(label);
    const ruler = rulerOf(cell);
    // L'elemento nascosto ha il testo dell'etichetta, con il suo carattere (14 px, peso 600: MuiInputLabel del tema)
    expect(ruler.textContent).toBe(label);
    expect(ownRulesOf(ruler)).toContain('visibility:hidden');
    expect(ownRulesOf(ruler)).toContain('font-size:0.875rem');
    expect(ownRulesOf(ruler)).toContain('font-weight:600');
    // La cella è l'elemento della riga: si divide lo spazio in parti uguali (base 0, come `flex: 1` di prima) e non scende sotto il testo
    expect(ownRulesOf(cell)).toContain('flex:1 1 0rem');
    expect(ownRulesOf(cell)).toContain('min-width:min-content');
    return cell;
  };

  // «Riscaldamento» è largo 102 px a 100%: nessuna base scritta a mano, il minimo di ogni campo è la sua etichetta, nella lingua in uso
  it.each([
    ['it', 'Serie', 'Riscaldamento'],
    ['en', 'Sets', 'Warm-up'],
  ])('in %s «%s» e «%s» stanno affiancati finché la parola sta intera, poi vanno a capo', async (lang, first, second) => {
    await i18n.changeLanguage(lang);
    setup();
    const a = expectFitCell(first);
    const b = expectFitCell(second);
    expect(a.parentElement).toBe(b.parentElement);
    expect(getComputedStyle(a.parentElement).flexWrap).toBe('wrap');
    for (const cell of [a, b]) expect(ownRulesOf(cell)).not.toContain('6.5rem');
  });

  it.each([
    ['it', 'Target', 'Minimo'],
    ['en', 'Target', 'Minimum'],
  ])('in %s nella forma per serie il campo segue la sua etichetta («%s», con «A cedimento» «%s») e la riga va a capo', async (lang, target, min) => {
    await i18n.changeLanguage(lang);
    setup();
    fireEvent.click(screen.getByLabelText(lang === 'en' ? 'Different sets' : 'Serie diverse'));
    const cell = expectFitCell(target);
    expect(getComputedStyle(cell.parentElement).flexWrap).toBe('wrap');
    expect(ownRulesOf(cell)).not.toContain('3.5rem');
    fireEvent.click(within(screen.getByRole('group', { name: lang === 'en' ? 'Set 1' : 'Serie 1' })).getByRole('checkbox'));
    expectFitCell(min);
    const label = within(screen.getByRole('group', { name: lang === 'en' ? 'Set 1' : 'Serie 1' })).getByLabelText(lang === 'en' ? 'To failure' : 'A cedimento').closest('label');
    expect(getComputedStyle(label).whiteSpace).toBe('normal');
  });

  // Lo spaziatore invisibile (alto come l'etichetta del campo) allinea la casella al campo; se la riga è andata a capo e la casella sta
  // sotto il campo lascerebbe un vuoto. Si decide dalla riga vera: la casella sta più in basso del campo. Lo spazio non è una soglia
  // scritta a mano (12,4 rem): dipende dalle etichette e dal testo.
  describe('spaziatore sopra «A cedimento»', () => {
    let resize;
    let observed;
    let boxTop;
    beforeEach(() => {
      boxTop = 0;
      resize = null;
      observed = [];
      vi.stubGlobal('ResizeObserver', class { constructor(cb) { resize = cb; } observe(el) { observed.push(el); } disconnect() {} });
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
        // La casella (con il suo spaziatore) è l'elemento della riga che contiene «A cedimento»; il campo sta a 0
        const top = this.querySelector(':scope > .MuiFormControlLabel-root') ? boxTop : 0;
        return { top, bottom: top + 40, left: 0, right: 0, width: 0, height: 40, x: 0, y: top, toJSON() {} };
      });
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
    const spacer = () => rowOf(1).getByRole('checkbox').closest('.MuiFormControlLabel-root').parentElement.querySelector('span.MuiInputLabel-root');

    it('con la casella accanto al campo c\'è', () => {
      setup();
      fireEvent.click(switchDiverse());
      expect(spacer()).not.toBeNull();
      expect(ownRulesOf(spacer())).toMatch(/visibility:hidden/);
    });

    it('quando la riga va a capo e la casella sta sotto il campo non c\'è, e torna quando stanno di nuovo accanto', () => {
      setup();
      fireEvent.click(switchDiverse());
      // Si osserva la riga (che cambia altezza quando la casella va a capo, o cambia larghezza), non altro
      expect(observed).toEqual([spacer().parentElement.parentElement]);
      boxTop = 60;
      act(() => resize());
      expect(spacer()).toBeNull();
      boxTop = 0;
      act(() => resize());
      expect(spacer()).not.toBeNull();
    });

    it('si misura anche all\'apertura, senza aspettare un ridimensionamento', () => {
      boxTop = 60;
      setup();
      fireEvent.click(switchDiverse());
      expect(spacer()).toBeNull();
    });
  });
});
