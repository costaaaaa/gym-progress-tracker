// L'obiettivo settimanale automatico (chi non ne ha scelto uno): segue i giorni della scheda attiva. Solo JavaScript
// puro, senza traduzioni né altro del browser: la stessa regola serve all'app. Riceve l'utente di user/read.php e
// numeri, restituisce oggetti; i testi e la data li compone chi chiama.

// Allenamenti a settimana al massimo: l'obiettivo scelto va da 1 a 7 e quello automatico (i giorni della scheda attiva)
// si ferma a 7, come sul server (WEEKLY_GOAL_MAX in backend/lib/gamification_rules.php).
export const WEEKLY_GOAL_MAX = 7;

// L'obiettivo automatico senza una scheda attiva (o con una scheda senza giorni), come sul server
export const WEEKLY_GOAL_DEFAULT = 3;

// L'obiettivo automatico di una scheda attiva con `days` giorni; `null` o 0 giorni = nessuna scheda
export const goalFromPlanDays = (days) => (days > 0 ? Math.min(days, WEEKLY_GOAL_MAX) : WEEKLY_GOAL_DEFAULT);

// L'obiettivo automatico in vigore questa settimana, o null se l'utente non è leggibile o ne ha scelto uno
const automaticGoal = (user) => {
  if (!user || user.weekly_goal != null || !Number.isInteger(user.weekly_goal_default)) return null;
  return user.weekly_goal_default;
};

// La salita già rimandata al lunedì ({ goal, from }), o null (un server vecchio non manda il campo)
const pendingRise = (user) => {
  const pending = user.weekly_goal_default_pending;
  return pending && Number.isInteger(pending.goal) ? pending : null;
};

// Un obiettivo scelto che parte lunedì (`weekly_goal_pending` con un numero): sul server vince su quello automatico,
// quindi da lunedì una salita dell'automatico non ha effetto (c'è solo da mercoledì a domenica, quando una salita vale
// dal lunedì)
const chosenFromMonday = (user) => Number.isInteger(user.weekly_goal_pending?.goal);

// Il cambio dell'obiettivo automatico che farebbe un'azione, letto sull'utente di prima: `planDaysAfter` sono i giorni
// che la scheda attiva avrebbe dopo l'azione (null se non ne resterebbe nessuna attiva). Dà null se l'obiettivo non
// cambia, o se è scelto; altrimenti { from, to, rises }: `from` è sempre quello in vigore questa settimana, `to` quello
// che seguirà la scheda. Una discesa vale subito; una salita da mercoledì a domenica vale dal lunedì (`rises`). Se la
// salita già rimandata porta proprio a `to`, o se `to` è quello in vigore, non c'è niente da dire. Con un obiettivo
// scelto che parte lunedì, una salita non ha effetto (null); una discesa vale per questa settimana.
export const weeklyGoalChange = (user, planDaysAfter) => {
  const current = automaticGoal(user);
  if (current === null) return null;
  const to = goalFromPlanDays(planDaysAfter);
  if (to === current) return null;
  if (to > current && (chosenFromMonday(user) || pendingRise(user)?.goal === to)) return null;
  return { from: current, to, rises: to > current };
};

// L'obiettivo dopo l'azione, letto sull'utente riletto: null con un obiettivo scelto (o utente illeggibile), altrimenti
// { goal, from } con la salita rimandata se c'è (`from` è la data Y-m-d del lunedì da cui vale) o quello in vigore
// (`from` null); con un obiettivo scelto che parte lunedì la salita rimandata non conta: quello in vigore
export const weeklyGoalAfter = (user) => {
  const current = automaticGoal(user);
  if (current === null) return null;
  const pending = chosenFromMonday(user) ? null : pendingRise(user);
  if (pending && typeof pending.from === 'string') return { goal: pending.goal, from: pending.from };
  return { goal: current, from: null };
};
