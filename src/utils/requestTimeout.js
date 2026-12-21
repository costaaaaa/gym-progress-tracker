// Tempo massimo di una richiesta verso il nostro backend: la regola, senza toccare fetch.
// L'intercettatore di window.fetch (context/AuthContext.jsx) la applica; il conteggio dei secondi si ferma quando fetch
// si risolve (arrivano le intestazioni), quindi una risposta lenta a scaricarsi non viene tagliata.
//
// Il limite c'è solo dove riprovare non fa danni:
// - ogni lettura (GET) tranne l'esportazione dei dati, che può essere lunga;
// - le scritture che si possono ripetere: ricevono lo stesso stato finale al secondo invio uguale.
// Tutto il resto (le altre scritture, la chat, gli indirizzi di altri siti) resta senza limite: il client direbbe «errore»
// quando il server può avere già fatto, e il secondo invio darebbe un doppione o un errore.
import { API_BASE_URL } from '../config';

export const REQUEST_TIMEOUT_MS = 30000;

const READS_WITHOUT_LIMIT = new Set(['api/user/export.php']);

// Idempotenza controllata sul PHP: record_workout (chiave del client), user_stats/create (una riga per giorno),
// update_settings (imposta valori), update_set (una correzione identica non scrive)
const REPEATABLE_WRITES = new Set([
  'api/workout/record_workout.php',
  'api/user_stats/create.php',
  'api/user/update_settings.php',
  'api/workout_history/update_set.php',
]);

// `target` è l'indirizzo già risolto (URL), `input` il primo argomento di fetch (stringa, URL o Request), `init` il secondo.
// Ritorna i millisecondi, oppure null se la richiesta non ha tempo massimo.
// Un Request ha sempre un suo signal anche quando chi lo ha creato non ne ha passato uno: non si può sapere, quindi
// del Request si legge solo il metodo. Il signal che conta è quello di `init`.
export function requestTimeoutMs(target, input, init) {
  if (target.origin !== window.location.origin || !target.pathname.startsWith(API_BASE_URL)) return null;
  if (init?.signal) return null;
  const path = target.pathname.slice(API_BASE_URL.length);
  const method = String(init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  if (method === 'GET') return READS_WITHOUT_LIMIT.has(path) ? null : REQUEST_TIMEOUT_MS;
  if (method === 'POST' && REPEATABLE_WRITES.has(path)) return REQUEST_TIMEOUT_MS;
  return null;
}
