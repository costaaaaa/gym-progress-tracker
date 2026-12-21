import { afterEach } from 'vitest';
import { act } from '@testing-library/react';

// `visualViewport` finto, come lo vede Safari iOS: il layout viewport non si rimpicciolisce (innerHeight resta quello), con la
// tastiera aperta si accorcia solo il viewport visibile. jsdom non ha `visualViewport`: qui lo si mette e lo si toglie a fine test.
const originalInnerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');

export const installViewport = ({ inner = 800, scale = 1, offsetTop = 0 } = {}) => {
  const viewport = Object.assign(new EventTarget(), { height: inner, offsetTop, scale });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: inner });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  const fire = () => act(() => { viewport.dispatchEvent(new Event('resize')); });
  return {
    viewport,
    // Tastiera alta `px` (0 = chiusa): il viewport visibile si accorcia e parte l'evento `resize`
    setKeyboard(px) { viewport.height = inner - px; fire(); },
    // Il viewport cambia senza evento (come uno scorrimento della pagina sotto la tastiera)
    set(values) { Object.assign(viewport, values); },
    fire,
  };
};

afterEach(() => {
  delete window.visualViewport;
  if (originalInnerHeight) Object.defineProperty(window, 'innerHeight', originalInnerHeight);
});
