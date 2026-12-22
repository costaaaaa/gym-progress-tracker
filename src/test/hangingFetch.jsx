import { useEffect, useState } from 'react';
import { vi } from 'vitest';
import { act } from '@testing-library/react';
import { requestTimeoutMs } from '../utils/requestTimeout';
import { json } from './dom';

// Aiuti dei test del tempo massimo delle richieste: intercettatore vero di AuthProvider, fetch finto sotto, timer finti.

// Nessuna risposta, ma la richiesta si ferma se il suo signal scatta (come fa fetch)
export const hang = (signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));

// Le pagine sono caricate a pigrizia: partono dopo che AuthProvider ha installato l'intercettatore
export const AfterProvider = ({ children }) => {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? children : null;
};

// Fa passare i secondi dei timer finti
export const advance = (seconds) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });

// Il tempo massimo (in ms, o null) che l'intercettatore dà alla prima richiesta fatta da `call`
export const limitOf = async (call) => {
  const fetchMock = vi.fn(() => Promise.resolve(json({ success: true })));
  vi.stubGlobal('fetch', fetchMock);
  await call();
  const [url, init] = fetchMock.mock.calls[0];
  return requestTimeoutMs(new URL(url, window.location.origin), url, init);
};
