// Ripresa di Focus con il testo al 200% (WCAG 1.4.4): il riquadro sta nello schermo, le parole lunghe si spezzano.
// jsdom non fa il layout: si controlla la struttura, la prova vera è la misura in browser
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeModeProvider } from '../../context/ThemeModeContext';
import i18n from '../../i18n';
import ResumePromptPhase from './ResumePromptPhase';
import { ownRulesOf } from '../../test/containerCss';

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

  // «Riprendi allenamento» a 320 px e 200% non ci sta (187 px di parola in 170): il riquadro toglie 1rem - 16px a ogni lato,
  // che a 100% fa 0 e a 200% fa 16 px. jsdom non calcola calc(), si legge la regola scritta
  it('il riquadro ha meno margine ai lati solo a testo ingrandito: a 100% il rientro resta 32 px', async () => {
    await i18n.changeLanguage('it');
    render(
      <ThemeModeProvider>
        <ResumePromptPhase draftToResume={{ startTime: new Date().toISOString(), selectedDay: { name: 'Giorno 1' } }} timeZone="Europe/Rome"
          retroDateInput="" onRetroDateChange={noop} onResume={noop} onFinished={noop} onDiscard={noop} />
      </ThemeModeProvider>
    );
    const paper = screen.getByRole('heading', { name: 'Allenamento in sospeso' }).parentElement;
    const rules = ownRulesOf(paper);
    expect(rules).toContain('padding-left:calc(32px - (1rem - 16px))');
    expect(rules).toContain('padding-right:calc(32px - (1rem - 16px))');
  });
});
