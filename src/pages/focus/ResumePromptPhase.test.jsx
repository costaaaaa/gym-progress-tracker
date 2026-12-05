// Ripresa di Focus con il testo al 200% (WCAG 1.4.4): il riquadro sta nello schermo, le parole lunghe si spezzano.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import ResumePromptPhase from './ResumePromptPhase';

const noop = () => {};

describe('testo al 200%', () => {
  it('il riquadro e il suo titolo si spezzano anche dentro una parola lunga e il riquadro può restringersi', async () => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <ResumePromptPhase draftToResume={{ startTime: new Date().toISOString(), selectedDay: { name: 'Giorno 1' } }} timeZone="Europe/Rome"
          retroDateInput="" onRetroDateChange={noop} onResume={noop} onFinished={noop} onDiscard={noop} />
      </ThemeModeProvider>
    );
    const paper = screen.getByRole('heading', { name: 'Allenamento in sospeso' }).parentElement;
    const style = getComputedStyle(paper);
    expect(style.overflowWrap).toBe('anywhere');
    expect(style.minWidth).toBe('0px');
  });
});
