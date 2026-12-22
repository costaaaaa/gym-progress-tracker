import { MUSCLE_GROUPS } from '../utils/recoveryGroups';

const ZERO_MUSCLES = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 0]));

// Risposta di dashboard.php per una settimana senza allenamenti: il server manda tutto a zero
export const emptyWeek = {
  success: true,
  detail: 'full',
  weekly_volume: { total_weight: 0, total_reps: 0 },
  weekly_sets: { week: ZERO_MUSCLES, previous_to_date: ZERO_MUSCLES, previous_total: 0 },
  recovery: {},
};
