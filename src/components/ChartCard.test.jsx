// Tabella dei punti del grafico: due misure nello stesso giorno sono due righe distinte, senza chiavi duplicate.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChartCard from './ChartCard';

afterEach(() => vi.restoreAllMocks());

describe('ChartCard, tabella', () => {
  it('due misure dello stesso giorno restano due righe e React non segnala chiavi duplicate', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ChartCard
        title="Peso"
        points={[{ x: 1, value: 80 }, { x: 1, value: 81 }]}
        domain={[0, 2]}
        valueLabel="81 kg"
        ariaLabel="Peso"
        table={{ head: ['Data', 'Peso'], rows: [['1 ott', '80 kg'], ['1 ott', '81 kg']] }}
      />,
    );
    expect(screen.getAllByRole('row', { hidden: true })).toHaveLength(3);
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/same key/);
  });
});

// jsdom non fa il layout: con il testo al 200% (WCAG 1.4.4) la tabella nascosta, larga quanto le sue colonne e fuori dal flusso,
// allargava la pagina (360 px su uno schermo di 320). La card è il riquadro che la taglia: posizionata e con l'overflow nascosto
describe('ChartCard, testo al 200%', () => {
  it('la tabella nascosta sta dentro la card, che è posizionata e taglia: non allarga la pagina', () => {
    render(
      <ChartCard title="Peso" points={[{ x: 1, value: 80 }, { x: 2, value: 81 }]} domain={[0, 3]} valueLabel="81 kg" ariaLabel="Peso"
        table={{ head: ['Data', 'Peso'], rows: [['1 ott', '80 kg'], ['2 ott', '81 kg']] }} />,
    );
    const table = screen.getByRole('table', { hidden: true });
    expect(getComputedStyle(table).position).toBe('absolute');
    const card = table.parentElement;
    expect(card.classList.contains('MuiCard-root')).toBe(true);
    expect(getComputedStyle(card).position).toBe('relative');
    expect(getComputedStyle(card).overflow).toBe('hidden');
  });
});
