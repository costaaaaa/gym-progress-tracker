// Il testo da mostrare quando una richiesta al server fallisce nel `catch`.
// - `fetch` che rigetta (rete assente, server non raggiungibile) è un TypeError: testo tradotto della rete.
// - una risposta che non è JSON (il server chiude dopo circa 60 s con una pagina HTML) fa lanciare un SyntaxError
//   a `response.json()`: testo tradotto del server.
// - una richiesta interrotta dal tempo massimo di 30 secondi (utils/requestTimeout.js) rigetta con un errore di nome
//   TimeoutError (o AbortError): il server non ha risposto, testo tradotto del server.
// - ogni altro errore (per esempio `throw new Error(data.message)`) mostra il suo messaggio, o `fallback` se è vuoto.
// Il limite: un TypeError nato da un difetto del codice dentro lo stesso `try` appare come errore di rete.
export function requestErrorText(error, t, fallback = '') {
  if (error instanceof TypeError) return t('common.error_network');
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return t('common.error_server');
  if (error instanceof SyntaxError) return t('common.error_server');
  return error?.message || fallback;
}
