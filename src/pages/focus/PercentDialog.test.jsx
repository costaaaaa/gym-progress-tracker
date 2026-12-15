// Finestra «Percentuali» di Focus: titolo, nome dell'esercizio come sottotitolo, la tabella e «Chiudi».
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import PercentDialog from './PercentDialog';

const mount = (props = {}) => render(
  <ThemeModeProvider>
    <PercentDialog open onClose={() => {}} oneRmKg={100} equipment="bilanciere" weightUnit="kg" exerciseName="Panca piana" {...props} />
  </ThemeModeProvider>,
);

beforeEach(async () => {
  await i18n.changeLanguage('it');
  localStorage.setItem('themeMode', 'light');
});

describe('PercentDialog', () => {
  it('è una finestra «Percentuali» col nome dell\'esercizio sotto il titolo e la tabella dentro', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Percentuali' });
    expect(within(dialog).getByText('Panca piana')).toBeTruthy();
    expect(within(dialog).getAllByRole('row')).toHaveLength(10);
    expect(within(dialog).getByText('Il migliore delle ultime 4 sessioni.')).toBeTruthy();
  });

  it('il passo del carico segue l\'attrezzo dell\'esercizio e l\'unità quella passata', () => {
    mount({ oneRmKg: 103.3, equipment: 'manubri' });
    expect(within(screen.getByRole('dialog')).getAllByRole('cell')[0].textContent).toBe('103,5 kg');
  });

  it('«Chiudi» è un pulsante da almeno 44 px che chiama onClose', () => {
    const onClose = vi.fn();
    mount({ onClose });
    const close = screen.getByRole('button', { name: 'Chiudi' });
    expect(parseInt(getComputedStyle(close).minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('chiusa non mostra nulla', () => {
    mount({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
