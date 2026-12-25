// Avviso con un comando (#279): jsdom non fa il layout e riscrive i valori in rem, si legge il testo delle regole che emotion ha
// scritto. La riga va a capo (`flex-wrap`) e il testo ha una base in rem dentro la riga: se non basta lo spazio il comando scende
// sotto il testo, che prende tutta la larghezza
import { expect } from 'vitest';
import { ownRulesOf, descendantRulesOf } from './containerCss';

export const expectActionWrapsBelowText = (alert) => {
  expect(ownRulesOf(alert)).toContain('flex-wrap:wrap');
  expect(descendantRulesOf(alert, '.MuiAlert-message')).toContain('flex:1 1 min(6.25rem, calc(100% - 34px))');
  expect(getComputedStyle(alert.querySelector('.MuiAlert-action')).marginLeft).toBe('auto');
};
