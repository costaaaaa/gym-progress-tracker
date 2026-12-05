// Finestra «Serie fatte» del Focus con il testo al 200% (WCAG 1.4.4): niente scorrimento orizzontale, le righe vanno a capo.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import SetsDoneDialog from './SetsDoneDialog';

const noop = () => {};
const exercise = { id: 1, exercise_name: 'Trazioni', planned_sets: [{ kind: 'working', reps_min: 8, reps_max: 8, to_failure: false, intensity_technique: null }] };

describe('testo al 200%', () => {
  const renderDialog = async () => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <SetsDoneDialog open onClose={noop} exercise={exercise} weightUnit="kg" techniqueOn onEditSet={noop}
          sets={[{ setNumber: 1, weight: 62.5, reps: 8, intensity_technique: 'rest_pause', is_warmup: false }]} />
      </ThemeModeProvider>
    );
  };

  it('titolo, testo e valori si spezzano anche dentro una parola lunga', async () => {
    await renderDialog();
    expect(getComputedStyle(screen.getByRole('dialog')).overflowWrap).toBe('anywhere');
  });

  it('nome della serie e valori stanno in una riga che va a capo: i valori restano a destra', async () => {
    await renderDialog();
    const row = screen.getByRole('button', { name: /62,5/ });
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    const values = screen.getByText(/62,5/).parentElement;
    expect(getComputedStyle(values).marginLeft).toBe('auto');
  });

  it('i bottoni in fondo vanno a capo', async () => {
    await renderDialog();
    const close = screen.getByRole('button', { name: 'Chiudi' });
    expect(getComputedStyle(close.parentElement).flexWrap).toBe('wrap');
  });
});
