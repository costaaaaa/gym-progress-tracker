// Campo di una riga con il segnaposto che può andare a capo (testo al 200%). jsdom non fa il layout: si controlla che sia una
// textarea alta come un campo normale e che resti di una riga
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TextField } from '@mui/material';
import { ThemeModeProvider } from '../context/ThemeModeContext';
import WrapPlaceholderField from './WrapPlaceholderField';

const renderField = (props = {}) => render(
  <ThemeModeProvider><WrapPlaceholderField placeholder="Nuovo esercizio (petto)" value="" onChange={() => {}} {...props} /></ThemeModeProvider>,
);

describe('WrapPlaceholderField', () => {
  it('il segnaposto sta in una textarea, che lo manda a capo invece di tagliarlo', () => {
    renderField();
    const field = screen.getByPlaceholderText('Nuovo esercizio (petto)');
    expect(field.tagName).toBe('TEXTAREA');
  });

  it('è alto come un campo di una riga: stesso padding verticale dell\'input del tema', () => {
    render(<ThemeModeProvider><TextField placeholder="x" value="" onChange={() => {}} /></ThemeModeProvider>);
    const plain = getComputedStyle(screen.getByPlaceholderText('x'));
    document.body.innerHTML = '';
    renderField({ placeholder: 'x' });
    const wrapped = getComputedStyle(screen.getByPlaceholderText('x'));
    expect(wrapped.paddingTop).toBe(plain.paddingTop);
    expect(wrapped.paddingBottom).toBe(plain.paddingBottom);
    expect(wrapped.paddingLeft).toBe(plain.paddingLeft);
  });

  it('con un\'icona prima del testo il rientro è quello del campo di una riga', () => {
    const icon = { startAdornment: <span>@</span> };
    render(<ThemeModeProvider><TextField placeholder="x" value="" onChange={() => {}} InputProps={icon} /></ThemeModeProvider>);
    const plain = screen.getByPlaceholderText('x');
    const plainRoot = getComputedStyle(plain.closest('.MuiOutlinedInput-root'));
    const plainInput = getComputedStyle(plain);
    const px = (list) => list.map(parseFloat);
    const plainPad = px([plainRoot.paddingLeft, plainRoot.paddingTop, plainInput.paddingLeft, plainInput.paddingTop]);
    document.body.innerHTML = '';
    renderField({ placeholder: 'x', InputProps: icon });
    const wrapped = screen.getByPlaceholderText('x');
    const root = getComputedStyle(wrapped.closest('.MuiOutlinedInput-root'));
    const input = getComputedStyle(wrapped);
    expect(px([root.paddingLeft, root.paddingTop, input.paddingLeft, input.paddingTop])).toEqual(plainPad);
  });

  it('Invio non va a capo, ma il onKeyDown di chi lo usa gira lo stesso', () => {
    const onKeyDown = vi.fn();
    renderField({ onKeyDown });
    const field = screen.getByPlaceholderText('Nuovo esercizio (petto)');
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(field, { key: 'a' })).toBe(true);
  });

  it('un testo incollato con degli a capo li perde', () => {
    const onChange = vi.fn((e) => e.target.value);
    renderField({ onChange });
    fireEvent.change(screen.getByPlaceholderText('Nuovo esercizio (petto)'), { target: { value: 'Panca\npiana' } });
    expect(onChange.mock.results[0].value).toBe('Panca piana');
  });

  // Invio invia il modulo (premendo il suo pulsante di invio); se chi usa il campo ha già gestito Invio (`preventDefault`: nel dialogo
  // dell'esercizio lo usa per creare), il modulo non si invia una seconda volta
  describe('Invio in un modulo', () => {
    const renderInForm = (onKeyDown) => {
      const onSubmit = vi.fn((e) => e.preventDefault());
      render(
        <ThemeModeProvider>
          <form onSubmit={onSubmit}>
            <WrapPlaceholderField placeholder="Nuovo esercizio (petto)" value="" onChange={() => {}} onKeyDown={onKeyDown} />
            <button type="submit">Invia</button>
          </form>
        </ThemeModeProvider>,
      );
      return { onSubmit, field: screen.getByPlaceholderText('Nuovo esercizio (petto)') };
    };

    it('Invio invia il modulo', () => {
      const { onSubmit, field } = renderInForm(undefined);
      fireEvent.keyDown(field, { key: 'Enter' });
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('se il onKeyDown di chi lo usa ha già gestito Invio (preventDefault) il modulo non si invia', () => {
      const { onSubmit, field } = renderInForm((e) => { if (e.key === 'Enter') e.preventDefault(); });
      expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
