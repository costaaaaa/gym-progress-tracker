import { act, fireEvent } from '@testing-library/react';

// Il tocco intero come lo vede la pagina: pointerdown, mousedown, il fuoco che si sposta (il browser lo sposta già al mousedown, non al
// click), pointerup, mouseup e click. `focus: 'button'` il fuoco passa al bottone toccato; 'field' resta dov'era (Safari iOS può non dare il
// fuoco ai bottoni: il campo di testo resta a fuoco e la tastiera aperta); 'body' lo perde (un elemento non focalizzabile).
export const tap = (element, { focus = 'button' } = {}) => act(() => {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  if (focus === 'button') element.focus();
  else if (focus === 'body') document.activeElement?.blur();
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
});

// I due casi del fuoco che contano per ogni gesto che dipende dalla tastiera
export const FOCUS_CASES = ['button', 'field'];
