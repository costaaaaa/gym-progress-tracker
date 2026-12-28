import { describe, it, expect } from 'vitest';
import { WEEKLY_GOAL_MAX, goalFromPlanDays, weeklyGoalChange, weeklyGoalAfter } from './weeklyGoal';

// L'utente di user/read.php com'è con l'obiettivo automatico: `d` = weekly_goal_default (in vigore questa settimana),
// `pending` = weekly_goal_default_pending (il cambio rimandato al lunedì, assente nel server vecchio), `chosen` = weekly_goal
const user = (d, { pending, chosen = null, chosenPending } = {}) => ({
  weekly_goal: chosen,
  weekly_goal_default: d,
  ...(chosenPending === undefined ? {} : { weekly_goal_pending: chosenPending }),
  ...(pending === undefined ? {} : { weekly_goal_default_pending: pending }),
});
const pending = (goal, from = '2027-01-04') => ({ goal, from });

describe('goalFromPlanDays', () => {
  it('i giorni della scheda, al massimo 7; 3 senza giorni', () => {
    expect(goalFromPlanDays(4)).toBe(4);
    expect(goalFromPlanDays(WEEKLY_GOAL_MAX)).toBe(7);
    expect(goalFromPlanDays(9)).toBe(7);
    expect(goalFromPlanDays(0)).toBe(3);
  });
});

describe('weeklyGoalChange: il cambio prima dell\'azione', () => {
  it('sale: da quello in vigore ai giorni della scheda dopo l\'azione', () => {
    expect(weeklyGoalChange(user(3), 4)).toEqual({ from: 3, to: 4, rises: true });
  });

  it('scende: da quello in vigore ai giorni della scheda dopo l\'azione', () => {
    expect(weeklyGoalChange(user(5), 3)).toEqual({ from: 5, to: 3, rises: false });
  });

  it('l\'obiettivo non cambia: nessun cambio', () => {
    expect(weeklyGoalChange(user(4), 4)).toBeNull();
  });

  it('con un obiettivo scelto in vigore: nessun cambio, qualunque sia la scheda', () => {
    expect(weeklyGoalChange(user(3, { chosen: 5 }), 6)).toBeNull();
    expect(weeklyGoalChange(user(5, { chosen: 2 }), 3)).toBeNull();
    expect(weeklyGoalChange(user(5, { chosen: 2 }), null)).toBeNull();
  });

  it('senza scheda attiva (null) o con zero giorni vale 3', () => {
    expect(weeklyGoalChange(user(5), null)).toEqual({ from: 5, to: 3, rises: false });
    expect(weeklyGoalChange(user(1), null)).toEqual({ from: 1, to: 3, rises: true });
    expect(weeklyGoalChange(user(5), 0)).toEqual({ from: 5, to: 3, rises: false });
    expect(weeklyGoalChange(user(3), null)).toBeNull();
  });

  it('una scheda oltre 7 giorni porta a 7, non oltre', () => {
    expect(weeklyGoalChange(user(6), 9)).toEqual({ from: 6, to: 7, rises: true });
    expect(weeklyGoalChange(user(7), 9)).toBeNull();
    expect(weeklyGoalChange(user(7), 8)).toBeNull();
  });

  describe('con una salita già rimandata al lunedì (D in vigore, P in arrivo)', () => {
    it('un\'azione che porta a quello che già arriverà: nessun cambio', () => {
      expect(weeklyGoalChange(user(3, { pending: pending(4) }), 4)).toBeNull();
    });

    it('la salita si annulla (l\'azione riporta a D): nessun cambio', () => {
      expect(weeklyGoalChange(user(3, { pending: pending(4) }), 3)).toBeNull();
      expect(weeklyGoalChange(user(3, { pending: pending(4) }), null)).toBeNull();
    });

    it('un altro giorno aggiunto (D 3, P 4, scheda da 4 → 5): sale da 3 a 5', () => {
      expect(weeklyGoalChange(user(3, { pending: pending(4) }), 5)).toEqual({ from: 3, to: 5, rises: true });
    });

    it('un giorno tolto che non annulla (D 3, P 5, scheda da 5 → 4): resta una salita, da 3 a 4', () => {
      expect(weeklyGoalChange(user(3, { pending: pending(5) }), 4)).toEqual({ from: 3, to: 4, rises: true });
    });

    it('scende sotto quello in vigore: da D, mai dai giorni della scheda', () => {
      expect(weeklyGoalChange(user(5, { pending: pending(6) }), 3)).toEqual({ from: 5, to: 3, rises: false });
      expect(weeklyGoalChange(user(5, { pending: pending(6) }), null)).toEqual({ from: 5, to: 3, rises: false });
    });

    it('una salita rimandata a 7 e una scheda oltre i 7 giorni: nessun cambio', () => {
      expect(weeklyGoalChange(user(6, { pending: pending(7) }), 9)).toBeNull();
    });
  });

  describe('con un obiettivo scelto che parte lunedì (weekly_goal_pending con un numero)', () => {
    it('una salita dell\'automatico non ha effetto: nessun cambio', () => {
      expect(weeklyGoalChange(user(3, { chosenPending: pending(6) }), 4)).toBeNull();
    });

    it('una discesa vale per questa settimana: resta un cambio', () => {
      expect(weeklyGoalChange(user(5, { chosenPending: pending(6) }), 3)).toEqual({ from: 5, to: 3, rises: false });
    });

    it('«torna al default da lunedì» (goal null) con un obiettivo scelto in vigore: resta com\'è, muto', () => {
      expect(weeklyGoalChange(user(3, { chosen: 5, chosenPending: pending(null) }), 4)).toBeNull();
    });

    it('«torna al default da lunedì» senza un obiettivo scelto in vigore: la salita resta un cambio', () => {
      expect(weeklyGoalChange(user(3, { chosenPending: pending(null) }), 4)).toEqual({ from: 3, to: 4, rises: true });
    });
  });

  it('server vecchio (campo assente) e campo null valgono uguale: nessuna salita rimandata', () => {
    expect(weeklyGoalChange(user(3), 4)).toEqual({ from: 3, to: 4, rises: true });
    expect(weeklyGoalChange(user(3, { pending: null }), 4)).toEqual({ from: 3, to: 4, rises: true });
  });

  it('utente illeggibile o senza obiettivo in vigore: nessun cambio, senza errori', () => {
    expect(weeklyGoalChange(null, 4)).toBeNull();
    expect(weeklyGoalChange(undefined, 4)).toBeNull();
    expect(weeklyGoalChange({}, 4)).toBeNull();
    expect(weeklyGoalChange({ weekly_goal: null }, 4)).toBeNull();
  });
});

describe('weeklyGoalAfter: l\'obiettivo dopo l\'azione', () => {
  it('in vigore: { goal, from: null }', () => {
    expect(weeklyGoalAfter(user(4))).toEqual({ goal: 4, from: null });
  });

  it('con una salita rimandata: quella, con il lunedì (Y-m-d) da cui vale', () => {
    expect(weeklyGoalAfter(user(3, { pending: pending(4, '2027-01-04') }))).toEqual({ goal: 4, from: '2027-01-04' });
  });

  it('server vecchio (campo assente) e campo null: quello in vigore', () => {
    expect(weeklyGoalAfter(user(3))).toEqual({ goal: 3, from: null });
    expect(weeklyGoalAfter(user(3, { pending: null }))).toEqual({ goal: 3, from: null });
  });

  it('con un obiettivo scelto che parte lunedì: ignora la salita rimandata, vale quello in vigore senza data', () => {
    expect(weeklyGoalAfter(user(3, { chosenPending: pending(6), pending: pending(4) }))).toEqual({ goal: 3, from: null });
  });

  it('con un obiettivo scelto in vigore: null, anche con una salita rimandata', () => {
    expect(weeklyGoalAfter(user(3, { chosen: 5 }))).toBeNull();
    expect(weeklyGoalAfter(user(3, { chosen: 5, pending: pending(4) }))).toBeNull();
  });

  it('utente illeggibile o senza obiettivo in vigore: null', () => {
    expect(weeklyGoalAfter(null)).toBeNull();
    expect(weeklyGoalAfter({})).toBeNull();
  });
});
