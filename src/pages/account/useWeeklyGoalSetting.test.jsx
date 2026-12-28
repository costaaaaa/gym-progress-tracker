// I campi dell'obiettivo settimanale dell'account (compresa la salita dell'obiettivo automatico rimandata al lunedì, assente
// per un server vecchio) e il testo della riga «Default (N)»: N è il valore che varrà da lunedì se c'è una salita rimandata,
// altrimenti quello in vigore. La richiesta di salvataggio (saveSettings) è il confine.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useWeeklyGoalSetting from './useWeeklyGoalSetting';
import { saveSettings } from './saveSettings';

vi.mock('./saveSettings', () => ({ saveSettings: vi.fn() }));

const LATER = { goal: 4, from: '2027-01-04' };
const setup = (account) => {
  const patchAccount = vi.fn();
  const hook = renderHook(() => useWeeklyGoalSetting(account, patchAccount));
  return { ...hook, patchAccount };
};

beforeEach(() => { saveSettings.mockReset(); });

describe('useWeeklyGoalSetting: i campi', () => {
  it('con la salita rimandata dell\'account li porta tutti e quattro', () => {
    const { result } = setup({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
    expect(result.current.fields).toEqual({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
  });

  it('senza il campo (un server vecchio) il campo è null, senza errori', () => {
    const { result } = setup({ weekly_goal: 4, weekly_goal_default: 3, weekly_goal_pending: null });
    expect(result.current.fields).toEqual({ weekly_goal: 4, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: null });
  });

  it('senza account: i valori di partenza, il campo nuovo null', () => {
    const { result } = setup(undefined);
    expect(result.current.fields).toEqual({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: null });
  });

  it('dopo il salvataggio mette nell\'account anche il campo nuovo della risposta', async () => {
    saveSettings.mockResolvedValue({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
    const { result, patchAccount } = setup({ weekly_goal: 5, weekly_goal_default: 3, weekly_goal_pending: null });
    await act(async () => { await result.current.change('default'); });
    expect(saveSettings).toHaveBeenCalledWith({ weekly_goal: null });
    expect(patchAccount).toHaveBeenCalledWith({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
  });

  it('dopo il salvataggio, se la risposta non ha il campo nuovo, nell\'account è null (e cancella quello di prima)', async () => {
    saveSettings.mockResolvedValue({ weekly_goal: 5, weekly_goal_default: 3, weekly_goal_pending: null });
    const { result, patchAccount } = setup({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
    await act(async () => { await result.current.change(5); });
    await waitFor(() => expect(patchAccount).toHaveBeenCalled());
    expect(patchAccount).toHaveBeenCalledWith({ weekly_goal: 5, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: null });
  });
});

describe('useWeeklyGoalSetting: la riga «Default (N)»', () => {
  it('senza salita rimandata N è l\'obiettivo in vigore', () => {
    const { result } = setup({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null });
    expect(result.current.label).toBe('Default (3)');
  });

  it('con la salita rimandata N è quello che varrà da lunedì', () => {
    const { result } = setup({ weekly_goal: null, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
    expect(result.current.label).toBe('Default (4)');
  });

  it('con un obiettivo scelto la riga dice quello, anche con la salita rimandata', () => {
    const { result } = setup({ weekly_goal: 2, weekly_goal_default: 3, weekly_goal_pending: null, weekly_goal_default_pending: LATER });
    expect(result.current.label).toBe('2 allenamenti');
  });
});
