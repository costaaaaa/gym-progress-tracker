// La tabella delle percentuali del 1RM: il contenuto che mostrano Focus e Progressi. Sola lettura: intestazioni, nove righe,
// il 1RM in cima nell'unità dell'account, la lingua.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import i18n from '../i18n';
import PercentTable from './PercentTable';
import { textBelow } from '../test/minText';
import { ownRulesOf, pseudoRulesOf, supportsRulesOf } from '../test/containerCss';

const NBSP = ' ';
const show = (props = {}) => render(
  <ThemeModeProvider>
    <PercentTable oneRmKg={103.3} equipment="bilanciere" unit="kg" {...props} />
  </ThemeModeProvider>,
);
const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const cells = (row) => within(row).getAllByRole('cell').map((cell) => cell.textContent);

beforeEach(async () => {
  await i18n.changeLanguage('it');
  localStorage.setItem('themeMode', 'light');
});
afterEach(() => localStorage.clear());

describe('tabella', () => {
  it('è una vera tabella con un nome e tre intestazioni di colonna', () => {
    show();
    const table = screen.getByRole('table', { name: 'Carichi e ripetizioni per percentuale del 1RM' });
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((th) => th.textContent)).toEqual(['% 1RM', 'Carico', 'Ripetizioni circa']);
    for (const th of headers) expect(th.getAttribute('scope')).toBe('col');
  });

  it('ha nove righe, e la prima cella di ognuna è l\'intestazione di riga', () => {
    show();
    const rows = bodyRows();
    expect(rows).toHaveLength(9);
    const heads = rows.map((row) => within(row).getByRole('rowheader'));
    expect(heads.map((th) => th.textContent)).toEqual(['100%', '95%', '90%', '85%', '80%', '75%', '70%', '65%', '60%']);
    for (const th of heads) expect(th.getAttribute('scope')).toBe('row');
    expect(rows[0].firstElementChild).toBe(heads[0]);
  });

  it('carichi e ripetizioni in kg, a bilanciere: multipli di 2,5', () => {
    show();
    expect(bodyRows().map(cells)).toEqual([
      [`102,5${NBSP}kg`, '1'], [`97,5${NBSP}kg`, '2'], [`92,5${NBSP}kg`, '3'], [`87,5${NBSP}kg`, '5'], [`82,5${NBSP}kg`, '8'],
      [`77,5${NBSP}kg`, '10'], [`72,5${NBSP}kg`, '13'], [`67,5${NBSP}kg`, '16'], [`62,5${NBSP}kg`, '20'],
    ]);
  });

  it('a manubri il passo è 0,5 kg', () => {
    show({ equipment: 'manubri' });
    expect(bodyRows().map(cells)[0]).toEqual([`103,5${NBSP}kg`, '1']);
    expect(bodyRows().map(cells)[4]).toEqual([`82,5${NBSP}kg`, '8']);
  });

  it('in libbre il 1RM e i carichi sono in lb', () => {
    show({ unit: 'lb', oneRmKg: 100 });
    // getByText confronta il testo con gli spazi normalizzati: lo spazio non separabile vale uno spazio
    expect(screen.getByText(`220,5 lb`)).toBeTruthy();
    expect(bodyRows().map(cells)[0]).toEqual([`220${NBSP}lb`, '1']);
    expect(bodyRows().map(cells)[3]).toEqual([`185${NBSP}lb`, '5']);
  });

  it('in inglese: testi e numeri con il punto', async () => {
    await i18n.changeLanguage('en');
    show();
    const table = screen.getByRole('table', { name: 'Loads and reps by percentage of 1RM' });
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['% 1RM', 'Load', 'Approx. reps']);
    expect(screen.getByText('Estimated 1RM')).toBeTruthy();
    expect(screen.getByText('The best of your last 4 sessions.')).toBeTruthy();
    expect(screen.getByText('Reps are an estimate.')).toBeTruthy();
    expect(screen.getByText(`103.3 kg`)).toBeTruthy();
  });
});

describe('in cima e in fondo', () => {
  it('«1RM stimato» col valore nell\'unità dell\'account e la riga sul migliore delle ultime 4 sessioni', () => {
    show();
    expect(screen.getByText('1RM stimato')).toBeTruthy();
    expect(screen.getByText(`103,3 kg`)).toBeTruthy();
    expect(screen.getByText('Il migliore delle ultime 4 sessioni.')).toBeTruthy();
  });

  it('sotto la tabella: le ripetizioni sono una stima', () => {
    show();
    const note = screen.getByText('Le ripetizioni sono una stima.');
    expect(screen.getByRole('table').compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('nessun testo sotto i 16 px', () => {
    const { container } = show();
    expect(textBelow(container, 16)).toEqual([]);
  });

  it('sola lettura: nessun campo e nessun pulsante', () => {
    show();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('testo al 200%', () => {
  // jsdom non fa il layout: si controlla lo stile che la tabella scrive, la prova vera è la misura in browser (scene `_testo200`)
  const numberCells = () => bodyRows().flatMap((row) => [...row.children]);

  it('un numero con il suo segno % o la sua unità non va mai a capo: le celle dei dati restano su una riga', () => {
    show();
    expect(numberCells()).toHaveLength(27);
    for (const cell of numberCells()) expect(getComputedStyle(cell).whiteSpace).toBe('nowrap');
  });

  it('nessuna cella si spezza ovunque', () => {
    show();
    for (const cell of screen.getByRole('table').querySelectorAll('th, td')) {
      expect(getComputedStyle(cell).overflowWrap).toBe('normal');
    }
  });

  it('le intestazioni di colonna possono andare a capo, fra le parole', () => {
    show();
    for (const th of within(screen.getByRole('table')).getAllByRole('columnheader')) expect(getComputedStyle(th).whiteSpace).toBe('normal');
  });

  it('se la tabella è più larga della finestra scorre in orizzontale nel suo riquadro: con un nome, raggiungibile da tastiera, con il fuoco visibile', () => {
    show();
    const region = screen.getByRole('region', { name: 'Tabella delle percentuali' });
    expect(region.contains(screen.getByRole('table'))).toBe(true);
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(getComputedStyle(region).overflowX).toBe('auto');
    expect(pseudoRulesOf(region, ':focus-visible')).toMatch(/outline:2px solid/);
  });

  it('il valore in cima resta a 1,75 rem: nessun @supports, nessuna regola cqw, nessun nowrap', () => {
    show({ oneRmKg: 199.5 });
    const value = screen.getByText('199,5 kg');
    expect(getComputedStyle(value).fontSize).toBe('28px'); // 1,75 rem
    expect(getComputedStyle(value).whiteSpace).not.toBe('nowrap');
    expect(getComputedStyle(value).overflowWrap).toBe('normal');
    expect(supportsRulesOf(value)).toEqual([]);
    expect(ownRulesOf(value)).not.toMatch(/cqw/);
  });

  // jsdom non fa il layout: il punto di a capo è lo spazio normale, l'unico fra numero e unità (lo spazio non separabile non lo è).
  // In en-ZA (come en-SE, en-FI, en-NO) il separatore delle migliaia è proprio lo spazio non separabile.
  it('il valore in cima ha un solo punto di a capo, fra il numero e l\'unità, mai dentro il numero: in italiano e in inglese, anche con le migliaia separate da uno spazio', async () => {
    for (const [language, browserLanguages, props, number, unit] of [
      ['it', ['it-IT'], { oneRmKg: 199.5 }, '199,5', 'kg'],
      ['it', ['it-IT'], { oneRmKg: 1234.5 }, '1.234,5', 'kg'],
      ['it', ['it-IT'], { unit: 'lb', oneRmKg: 100.36 }, '221,25', 'lb'],
      ['en', ['en-US'], { oneRmKg: 1234.5 }, '1,234.5', 'kg'],
      ['en', ['en-ZA'], { oneRmKg: 1234.5 }, `1${NBSP}234,5`, 'kg'],
      ['en', ['en-ZA'], { unit: 'lb', oneRmKg: 489.993 }, `1${NBSP}080,25`, 'lb'],
    ]) {
      await i18n.changeLanguage(language);
      const spy = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(browserLanguages);
      let view;
      try {
        view = show(props);
        const value = screen.getByText(i18n.t('progress.kind.oneRM')).nextElementSibling;
        expect(value.textContent).toBe(`${number} ${unit}`);
        expect(value.textContent.match(/[ \u00a0\u200b\u00ad-]/g)).toEqual(number.includes(NBSP) ? [NBSP, ' '] : [' ']);
      } finally {
        view?.unmount();
        spy.mockRestore();
      }
    }
  });

  it('il valore in cima è un elemento solo, con il testo intero: «80 kg» si legge come un valore, non due pezzi', () => {
    show({ oneRmKg: 80 });
    // «80 kg» è anche il 100% in tabella: il valore è l'elemento sotto «1RM stimato»
    const value = screen.getByText('1RM stimato').nextElementSibling;
    expect(value.textContent).toBe('80 kg');
    expect(value.children).toHaveLength(0);
  });

  // Il riquadro c'è sempre, ma a testo normale non scorre: il nome non deve dire che scorre (in italiano lo controlla il test del riquadro)
  it('il nome del riquadro, in inglese, è «Percentages table»', async () => {
    await i18n.changeLanguage('en');
    show();
    const name = screen.getByRole('region').getAttribute('aria-label');
    expect(name).toBe('Percentages table');
  });
});
