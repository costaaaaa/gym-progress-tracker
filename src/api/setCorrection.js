import { API_BASE_URL } from '../config';

// Corregge una serie già salvata (workout_history/update_set.php): peso in kg, ripetizioni e tecnica. Lo usano lo Storico e il
// riepilogo del Focus dopo «Salva». Non lancia mai: { set } con la serie com'è ora, oppure { error } col messaggio da mostrare.
export const correctSavedSet = async (t, setId, { weight, reps, intensity_technique }) => {
  try {
    const response = await fetch(`${API_BASE_URL}api/workout_history/update_set.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ set_id: setId, weight, reps: parseInt(reps, 10), intensity_technique }),
      credentials: 'include'
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success || !data.set) return { error: data.message || t('history.set_edit.error') };
    return { set: data.set };
  } catch (error) {
    console.error('Error correcting set:', error);
    return { error: t('history.set_edit.network_error') };
  }
};
