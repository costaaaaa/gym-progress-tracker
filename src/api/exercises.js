import { API_BASE_URL } from '../config';
import i18n from '../i18n';
import { requestErrorText } from '../utils/requestError';

// Endpoint degli esercizi (backend/api/exercise/ e backend/api/admin/exercises.php). Ogni funzione
// ritorna { ok, status, data } e non lancia mai: i messaggi d'errore arrivano dal server (data.message), già nella lingua dell'utente.
// request e post servono anche agli altri endpoint admin (api/reports.js).
export const request = async (path, options = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}api/${path}`, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok && data?.success === true, status: response.status, data };
  } catch (error) {
    // Rete assente: testo di rete. Richiesta interrotta dal tempo massimo (solo le letture): il server non risponde (utils/requestError.js).
    // Una risposta non JSON non passa di qui: dà lo `status` HTTP e `data: null`.
    return { ok: false, status: 0, data: { message: requestErrorText(error, i18n.t, i18n.t('exercise.error_connection')) } };
  }
};

export const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });

// Esercizio personale: lo vede solo chi lo crea finché un admin non lo approva.
// 409 con data.code === 'duplicate' → data.exercise è quello già esistente, da selezionare.
// primaryMuscle è obbligatorio per il gruppo "gambe" (il server lo valida); gli altri gruppi
// lo derivano da soli se non lo si manda.
export const createExercise = (name, muscleGroup, primaryMuscle) =>
  post('exercise/create.php', { name, muscle_group: muscleGroup, ...(primaryMuscle ? { primary_muscle: primaryMuscle } : {}) });

// Fino a 3 esercizi visibili con un nome simile ("Forse cercavi"), per evitare doppioni
export const findSimilarExercises = (name) =>
  request(`exercise/similar.php?name=${encodeURIComponent(name)}`);

export const listAdminExercises = (status = 'pending') =>
  request(`admin/exercises.php?status=${encodeURIComponent(status)}`);
export const adminExerciseAction = (action, extra = {}) => post('admin/exercises.php', { action, ...extra });

export const errorMessage = (res, fallback = i18n.t('exercise.error_generic')) => res?.data?.message || fallback;

// Etichetta per gli esercizi personali (null per quelli del catalogo)
export const personalLabel = (exercise) => {
  if (!exercise?.is_mine || exercise.status === 'approved') return null;
  return exercise.status === 'pending' ? i18n.t('exercise.personal_pending') : i18n.t('exercise.personal');
};
