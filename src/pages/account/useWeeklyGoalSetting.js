import { useTranslation } from 'react-i18next';
import { saveSettings } from './saveSettings';
import useSettingSave from '../../hooks/useSettingSave';

// I quattro campi dell'obiettivo settimanale, dall'account o dalla risposta del server. `weekly_goal_default_pending`
// ({ goal, from }) è la salita dell'obiettivo automatico rimandata al lunedì: un server vecchio non la manda (null)
const goalFields = (data) => ({
  weekly_goal: data.weekly_goal ?? null,
  weekly_goal_default: data.weekly_goal_default ?? 3,
  weekly_goal_pending: data.weekly_goal_pending ?? null,
  weekly_goal_default_pending: data.weekly_goal_default_pending ?? null,
});

// L'obiettivo automatico che mostra «Default (N)»: quello che varrà da lunedì se c'è una salita rimandata, altrimenti quello
// in vigore
const defaultGoalOf = (fields) => fields.weekly_goal_default_pending?.goal ?? fields.weekly_goal_default;

// L'obiettivo mostrato è quello scelto per ultimo: il cambio in attesa, se c'è, altrimenti quello in vigore
const shownChoice = (fields) => {
  const shown = fields.weekly_goal_pending ? fields.weekly_goal_pending.goal : fields.weekly_goal;
  return shown ?? 'default';
};

// L'obiettivo settimanale dell'account. `fields` sono i suoi quattro campi; `value` la scelta mostrata (un numero da 1 a 7 o
// 'default'), la stessa per la riga e per la finestra: quella dell'account e, solo mentre si salva, la scelta in corso;
// `defaultGoal` è il numero di «Default (N)»; `label` è il testo della riga. `change(next)` salva, mette i quattro campi
// della risposta nell'account della cornice (`patchAccount`) e torna true se è riuscito: la finestra resta aperta e
// l'esito sta in `status` o in `error`.
export default function useWeeklyGoalSetting(account, patchAccount) {
  const { t } = useTranslation();
  const { pending, error, status, save, clearOutcome } = useSettingSave({
    errorText: t('account.weekly_goal.error'),
    savedText: t('account.weekly_goal.saved'),
  });
  const fields = goalFields(account ?? {});
  const value = pending ?? shownChoice(fields);
  const defaultGoal = defaultGoalOf(fields);
  const label = value === 'default'
    ? t('account.weekly_goal.default', { n: defaultGoal })
    : t('account.weekly_goal.value', { count: value });

  const change = (next) => save(next, async () => {
    const data = await saveSettings({ weekly_goal: next === 'default' ? null : next });
    patchAccount(goalFields(data));
  });

  return { fields, value, defaultGoal, label, saving: pending !== null, error, status, change, clearOutcome };
}
