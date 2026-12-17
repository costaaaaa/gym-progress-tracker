// Il titolo di una finestra con la X di chiusura in testata: il titolo resta l'unico nome della finestra, la X sta fuori
// dall'intestazione, è un pulsante da 44 px chiamato «Chiudi» e, con la chiusura bloccata, non chiude e resta aria-disabled.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Box, Dialog, DialogContent, DialogTitle } from '@mui/material';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import { pseudoRulesOf } from '../test/containerCss';
import DialogTitleWithClose from './DialogTitleWithClose';

beforeEach(() => localStorage.setItem('themeMode', 'light'));

const mount = ({ title = 'Percentuali', titleProps = {}, ...dialogProps } = {}) => render(
  <ThemeModeProvider>
    <Dialog open aria-labelledby="t" {...dialogProps}>
      <DialogTitleWithClose id="t" onClose={dialogProps.onClose ?? (() => {})} {...titleProps}>{title}</DialogTitleWithClose>
      <DialogContent>Il contenuto</DialogContent>
    </Dialog>
  </ThemeModeProvider>,
);

describe('DialogTitleWithClose', () => {
  it('il nome della finestra è il solo testo del titolo: la X sta fuori dall\'intestazione con l\'id', () => {
    mount();
    const dialog = screen.getByRole('dialog', { name: 'Percentuali' });
    const heading = within(dialog).getByRole('heading', { name: 'Percentuali', level: 2 });
    expect(heading.id).toBe('t');
    expect(heading.contains(screen.getByRole('button', { name: 'Chiudi' }))).toBe(false);
  });

  it('la X è un pulsante «Chiudi» con l\'icona Close, da 44×44 px che non si restringe', () => {
    mount();
    const close = screen.getByRole('button', { name: 'Chiudi' });
    expect(close.querySelector('[data-testid="CloseIcon"]')).toBeTruthy();
    const style = getComputedStyle(close);
    expect(style.width).toBe('44px');
    expect(style.height).toBe('44px');
    expect(style.flexShrink).toBe('0');
  });

  it('il titolo può stringersi e andare a capo, la X no', () => {
    mount({ title: 'Un titolo molto molto lungo che a 320 px va a capo' });
    const heading = screen.getByRole('heading');
    expect(getComputedStyle(heading).minWidth).toBe('0px');
    expect(getComputedStyle(heading).flexGrow).toBe('1');
    expect(getComputedStyle(heading.parentElement).display).toBe('flex');
    expect(getComputedStyle(heading.parentElement).alignItems).toBe('flex-start');
  });

  // La finestra di questo test non porta DIALOG_TEXT_SX: una parola lunga si spezza per merito del titolo, non di chi lo ospita
  it('il titolo spezza una parola lunga da solo, anche se la finestra non lo fa', () => {
    mount({ title: 'Parolalunghissimachenonstanellalarghezzadellafinestra' });
    expect(getComputedStyle(screen.getByRole('dialog')).overflowWrap).not.toBe('anywhere');
    expect(getComputedStyle(screen.getByRole('heading')).overflowWrap).toBe('anywhere');
  });

  // Il centro della X (margine sopra + metà dei 44 px) sta sul centro della prima riga del titolo (padding sopra + metà della riga):
  // i numeri si leggono dallo stile calcolato del titolo, dal tema, non da una cifra scritta qui
  it('la X è centrata sulla prima riga del titolo a 100%', () => {
    mount();
    const heading = getComputedStyle(screen.getByRole('heading'));
    const close = getComputedStyle(screen.getByRole('button', { name: 'Chiudi' }));
    const fontSizePx = heading.fontSize.endsWith('rem') ? parseFloat(heading.fontSize) * 16 : parseFloat(heading.fontSize);
    const firstLineCentre = parseFloat(heading.paddingTop) + (fontSizePx * parseFloat(heading.lineHeight)) / 2;
    expect(parseFloat(close.marginTop) + parseFloat(close.height) / 2).toBeCloseTo(firstLineCentre, 5);
  });

  // MUI toglie il padding sopra DialogContent quando segue subito un DialogTitle: con il Box della X in mezzo la regola non scatta
  // da sola. Il confronto è con il DialogTitle semplice, non con un numero scritto a mano.
  it('lo spazio tra titolo e contenuto è quello del DialogTitle semplice di MUI', () => {
    const paddingTopOfContent = (title) => {
      const { unmount } = render(
        <ThemeModeProvider>
          <Dialog open aria-labelledby="t">
            {title}
            <DialogContent>Il contenuto</DialogContent>
          </Dialog>
        </ThemeModeProvider>,
      );
      const padding = getComputedStyle(document.querySelector('.MuiDialogContent-root')).paddingTop;
      unmount();
      return padding;
    };
    const plain = paddingTopOfContent(<DialogTitle id="t">Percentuali</DialogTitle>);
    const withClose = paddingTopOfContent(<DialogTitleWithClose id="t" onClose={() => {}}>Percentuali</DialogTitleWithClose>);
    expect(plain).toBe('0px');
    expect(withClose).toBe(plain);
  });

  it('la X chiama onClose', () => {
    const onClose = vi.fn();
    mount({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('con la chiusura bloccata la X è aria-disabled, non disabled, e non chiude', () => {
    const onClose = vi.fn();
    mount({ onClose, titleProps: { blocked: true } });
    const close = screen.getByRole('button', { name: 'Chiudi' });
    expect(close.disabled).toBe(false);
    expect(close.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(close);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sbloccata la X non è aria-disabled', () => {
    mount();
    expect(screen.getByRole('button', { name: 'Chiudi' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('la X prende il colore del testo della finestra', () => {
    render(
      <ThemeModeProvider>
        <Box sx={{ color: 'rgb(1, 2, 3)' }}>
          <DialogTitleWithClose id="t" onClose={() => {}}>Titolo</DialogTitleWithClose>
        </Box>
      </ThemeModeProvider>,
    );
    expect(getComputedStyle(screen.getByRole('button', { name: 'Chiudi' })).color).toBe('rgb(1, 2, 3)');
  });

  it('`sx` va sul titolo (colore, spazio sotto), non sulla X', () => {
    mount({ titleProps: { sx: { color: 'rgb(4, 5, 6)', pb: 0.5 } } });
    expect(getComputedStyle(screen.getByRole('heading')).color).toBe('rgb(4, 5, 6)');
    expect(getComputedStyle(screen.getByRole('button', { name: 'Chiudi' })).color).not.toBe('rgb(4, 5, 6)');
  });

  // jsdom non calcola gli stili di :focus-visible: si legge la regola che emotion ha scritto per la classe del fuoco da tastiera
  it.each(['light', 'dark'])('con la tastiera la X ha l\'anello del fuoco del tema (%s)', (mode) => {
    localStorage.setItem('themeMode', mode);
    mount();
    const ring = pseudoRulesOf(screen.getByRole('button', { name: 'Chiudi' }), '.Mui-focusVisible');
    expect(ring).toMatch(/outline:2px solid #[0-9a-fA-F]{3,8}/);
    expect(ring).not.toMatch(/outline:(none|0)/);
  });
});
