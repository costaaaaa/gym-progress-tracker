// Finestra «Percentuali» di Focus: titolo con la X «Chiudi» in testata, nome dell'esercizio come sottotitolo, la tabella; niente pulsanti in fondo.
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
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

  // Come su `main` (DialogTitle semplice): il titolo ha 4 px sotto (pb: 0.5) e il contenuto 0 sopra, così il nome dell'esercizio sta a 4 px
  it('lo spazio tra il titolo e il nome dell\'esercizio è quello di prima: 4 px sotto il titolo, 0 sopra il contenuto', () => {
    mount();
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Percentuali' })).paddingBottom).toBe('4px');
    expect(getComputedStyle(document.querySelector('.MuiDialogContent-root')).paddingTop).toBe('0px');
  });

  it('il passo del carico segue l\'attrezzo dell\'esercizio e l\'unità quella passata', () => {
    mount({ oneRmKg: 103.3, equipment: 'manubri' });
    expect(within(screen.getByRole('dialog')).getAllByRole('cell')[0].textContent).toBe('103,5 kg');
  });

  it('«Chiudi» è la X in testata, da 44 px, fuori dal titolo che dà il nome alla finestra; in fondo non c\'è nessun pulsante', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Percentuali' });
    const close = within(dialog).getByRole('button', { name: 'Chiudi' });
    expect(getComputedStyle(close).height).toBe('44px');
    expect(getComputedStyle(close).width).toBe('44px');
    expect(within(dialog).getByRole('heading', { name: 'Percentuali' }).contains(close)).toBe(false);
    expect(within(dialog).getAllByRole('button')).toEqual([close]);
    expect(dialog.querySelector('.MuiDialogActions-root')).toBeNull();
  });

  it.each([
    ['la X', () => fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }))],
    ['Esc', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
    ['il clic fuori', () => fireEvent.click(document.querySelector('.MuiBackdrop-root'))],
  ])('%s chiama onClose', (_name, act) => {
    const onClose = vi.fn();
    mount({ onClose });
    act();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('chiusa con la X, il fuoco torna al pulsante che aveva aperto la finestra', async () => {
    const Page = () => {
      const [open, setOpen] = useState(false);
      return (
        <ThemeModeProvider>
          <button type="button" onClick={() => setOpen(true)}>Apri</button>
          <PercentDialog open={open} onClose={() => setOpen(false)} oneRmKg={100} equipment="bilanciere" weightUnit="kg" />
        </ThemeModeProvider>
      );
    };
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Apri' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('i colori di Focus restano sul titolo e la X li eredita', () => {
    mount();
    const dialog = screen.getByRole('dialog');
    expect(getComputedStyle(screen.getByRole('button', { name: 'Chiudi' })).color).toBe(getComputedStyle(dialog).color);
    expect(getComputedStyle(screen.getByRole('heading', { name: 'Percentuali' })).color).toBe(getComputedStyle(dialog).color);
  });

  it('chiusa non mostra nulla', () => {
    mount({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
