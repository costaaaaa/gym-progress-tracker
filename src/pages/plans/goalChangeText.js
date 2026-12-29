// La riga che dice come cambia l'obiettivo settimanale automatico (`change` = { from, to, rises } di utils/weeklyGoal.js):
// una salita vale dal lunedì successivo se il cambio è da mercoledì a domenica, una discesa vale da questa settimana.
// Dentro le conferme di eliminazione di un giorno e di una scheda e in quella di attivazione.
const goalChangeText = (t, change) => (change.rises
  ? t('plans.goal_change.rise', { from: change.from, to: change.to })
  : t('plans.goal_change.drop', { from: change.from, count: change.to }));

export default goalChangeText;
