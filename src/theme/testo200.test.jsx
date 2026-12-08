// Campi nel tema con il testo al 200% (WCAG 1.4.4): niente puntini che nascondono il valore. jsdom non fa il layout:
// si controlla il CSS che il tema scrive (a 100% un valore che sta in una riga resta in una riga)
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { ThemeModeProvider } from '../context/ThemeModeContext';

describe('InputLabel: l\'etichetta lunga va a capo', () => {
  it('l\'etichetta sopra il campo non si taglia con i puntini', () => {
    render(
      <ThemeModeProvider>
        <FormControl fullWidth>
          <InputLabel id="e-label">Tecnica di intensità (opzionale)</InputLabel>
        </FormControl>
      </ThemeModeProvider>,
    );
    const style = getComputedStyle(screen.getByText('Tecnica di intensità (opzionale)'));
    expect(style.whiteSpace).toBe('normal');
    expect(style.overflowWrap).toBe('anywhere');
  });
});

describe('Select: il valore lungo va a capo', () => {
  it('il valore scelto non si taglia con i puntini: va a capo, anche dentro una parola lunga', () => {
    render(
      <ThemeModeProvider>
        <FormControl fullWidth>
          <InputLabel id="t-label">Tecnica</InputLabel>
          <Select labelId="t-label" label="Tecnica" value="a" onChange={() => {}}>
            <MenuItem value="a">Drop set (stripping)</MenuItem>
          </Select>
        </FormControl>
      </ThemeModeProvider>,
    );
    const select = screen.getByRole('combobox');
    const style = getComputedStyle(select);
    expect(style.whiteSpace).toBe('normal');
    expect(style.overflowWrap).toBe('anywhere');
  });
});
