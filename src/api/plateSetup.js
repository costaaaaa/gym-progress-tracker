import { API_BASE_URL } from '../config';

// Salva le preferenze di dischi e bilancieri: `setup` è l'oggetto di sole differenze (vedi writePlateSetup) o null
// (tutto predefinito), e sostituisce intero il precedente. Non lancia mai: { ok: true, plateSetup, exerciseBars } con
// quello che il server ha salvato (le scelte dei bilancieri eliminati sono già tolte da exerciseBars), oppure { ok: false }.
export const savePlateSetup = async (setup) => {
  try {
    const response = await fetch(`${API_BASE_URL}api/user/update_settings.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ plate_setup: setup }),
    });
    const data = await response.json().catch(() => null);
    const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!response.ok || data?.success !== true || !(data.plate_setup === null || isObject(data.plate_setup)) || !isObject(data.exercise_bars)) {
      return { ok: false };
    }
    return { ok: true, plateSetup: data.plate_setup, exerciseBars: data.exercise_bars };
  } catch {
    return { ok: false };
  }
};
