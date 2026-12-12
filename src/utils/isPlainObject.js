// Un oggetto semplice: non null e non una lista. Serve a chi legge una risposta del server di cui non si fida.
export const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
