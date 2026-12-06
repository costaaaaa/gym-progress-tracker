// Menu «Altre azioni» del Focus con il testo al 200% (WCAG 1.4.4): le voci vanno a capo, non escono dal menu.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import ActionsMenu from './ActionsMenu';

const noop = () => {};
const open = async (canEditSession) => {
  await i18n.changeLanguage('it');
  render(
    <ThemeModeProvider>
      <ActionsMenu currentSlot={{ isWarmup: true, workingIndex: 0 }} canEditSession={canEditSession} canSwap
        onSkipWarmup={noop} onSkipSet={noop} onSkipExercise={noop} onOpenPicker={noop} />
    </ThemeModeProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
};

describe('testo al 200%', () => {
  it('le voci del menu possono andare a capo (di base il testo di MUI non va a capo)', async () => {
    await open(true);
    for (const name of ['Salta riscaldamento', 'Salta esercizio', 'Cambia esercizio', 'Aggiungi esercizio']) {
      const style = getComputedStyle(screen.getByRole('menuitem', { name }));
      expect(style.whiteSpace).toBe('normal');
      // «riscaldamento» al 200% è più largo del menu: la parola si spezza
      expect(style.overflowWrap).toBe('anywhere');
    }
  });

  it('con la scritta «Plus» il nome della voce può restringersi e «Plus» resta intero', async () => {
    await open(false);
    const item = screen.getByRole('menuitem', { name: 'Cambia esercizio (Plus)' });
    const label = screen.getByText('Cambia esercizio');
    expect(getComputedStyle(label).minWidth).toBe('0px');
    const tag = screen.getAllByText('Plus')[0];
    expect(item.contains(tag)).toBe(true);
    expect(getComputedStyle(tag).flexShrink).toBe('0');
  });
});
