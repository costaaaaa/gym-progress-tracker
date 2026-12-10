// Campo data: su telefono il nome accessibile comincia con l'etichetta visibile (2.5.3); su desktop il pulsante
// del calendario resta quello di MUI.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import DateLocalization from '../i18n/DateLocalization';
import LabeledDatePicker from './LabeledDatePicker';
import i18n from '../i18n';
import { mockPointer } from '../test/pointer';
import { isInlineContainer } from '../test/containerCss';

afterEach(async () => { await i18n.changeLanguage('it'); });

const mount = (value = null, label = 'Data di nascita') => render(
  <DateLocalization><LabeledDatePicker label={label} value={value} onChange={() => {}} /></DateLocalization>,
);

describe('LabeledDatePicker', () => {
  it('telefono: il nome contiene l\'etichetta e dice la data scelta', () => {
    mockPointer(false);
    mount(new Date(2000, 0, 15));
    expect(screen.getByRole('textbox', { name: /^Data di nascita, Scegli la data.*2000/ })).toBeTruthy();
  });

  it('telefono, senza data: etichetta e invito a sceglierla', () => {
    mockPointer(false);
    mount();
    expect(screen.getByRole('textbox', { name: 'Data di nascita, Scegli la data' })).toBeTruthy();
  });

  it('telefono in inglese', async () => {
    await i18n.changeLanguage('en');
    mockPointer(false);
    mount(null, 'Date of birth');
    expect(screen.getByRole('textbox', { name: 'Date of birth, Choose date' })).toBeTruthy();
  });

  it('desktop: il pulsante del calendario non cambia nome', () => {
    mockPointer(true);
    mount();
    expect(screen.getByRole('button', { name: 'Scegli la data' })).toBeTruthy();
  });
});

// Testo al 200% (WCAG 1.4.4): in una finestra stretta la data non sta più accanto al pulsante del calendario; il pulsante scende
// sotto il campo, con una larghezza minima della data in `ch` (segue il carattere). jsdom non fa il layout: si controlla il CSS scritto
describe('LabeledDatePicker · testo al 200%', () => {
  it('il pulsante del calendario va a capo sotto la data invece di restringerla', () => {
    mockPointer(true);
    mount();
    const input = screen.getByRole('textbox');
    const root = input.closest('.MuiOutlinedInput-root');
    expect(getComputedStyle(root).flexWrap).toBe('wrap');
    expect(getComputedStyle(input).flexGrow).toBe('1');
    expect(getComputedStyle(input).flexBasis).not.toBe('');
    expect(getComputedStyle(input).width).toBe('auto');
  });

  it('la data ha 14 caratteri di spazio: con 12 il segnaposto «GG/MM/AAAA», con lettere larghe, usciva di 7 px a 320 px', () => {
    mockPointer(true);
    mount();
    const rules = [...document.querySelectorAll('style')].map((el) => el.textContent).join('');
    expect(rules).toContain('flex:1 1 14ch');
  });

  // A 100% il campo non è mai più stretto di 12 rem: nulla cambia. Il campo è il contenitore (il rem segue il testo), così non serve
  // che l'antenato lo sia; con 14 caratteri di spazio e il rientro di 14 px a destra, «GG/MM/AAAA» a 320 px e 200% usciva ancora di 7 px
  it('il campo è un contenitore e, stretto (sotto 8,5 rem), toglie il rientro a destra dell\'input: a 100% non scatta mai', () => {
    mockPointer(true);
    mount();
    const field = document.querySelector('input').closest('.MuiTextField-root');
    expect(isInlineContainer(field)).toBe(true);
    const rules = [...document.querySelectorAll('style')].map((el) => el.textContent).join('');
    const cls = [...field.classList].find((c) => c.startsWith('css-'));
    expect(rules).toContain(`@container (max-width: 8.5rem){.${cls} .MuiOutlinedInput-input{padding-right:2px;margin-right:-14px;}}`);
    // fuori dalla query (a ogni larghezza) la regola dell'input non tocca il rientro
    expect(rules).not.toMatch(new RegExp(`(?<!\\{)\\.${cls} \\.MuiOutlinedInput-input\\{[^}]*padding-right`));
  });

  // Con il pulsante del calendario sotto la data, il rientro a destra del campo (14 px, per il pulsante) non serve a nulla: il margine
  // negativo dell'input pari a quel rientro gli lascia quei 14 px (a 320 px e 200% «GG/MM/AAAA», 217 px, aveva 208 px e restava tagliato)
  it('il margine negativo dell\'input è il rientro a destra che MUI dà al campo con il pulsante', () => {
    mockPointer(true);
    mount();
    const root = document.querySelector('input').closest('.MuiOutlinedInput-root');
    expect(root.classList.contains('MuiInputBase-adornedEnd')).toBe(true);
    expect(getComputedStyle(root).paddingRight).toBe('14px');
  });

  // MUI dà al contenitore del pulsante `height: 0.01em`, per non allungare la riga. Quando il pulsante va a capo sotto la data (testo
  // ingrandito, anche tra 8,5 e 10 rem di campo) quella riga è alta quasi zero: il pulsante la sborda in alto sull'input e in basso sul
  // testo d'aiuto. Con l'altezza del contenuto la riga lo contiene; in una riga sola il pulsante (40 px) è basso come l'input o meno
  it('il contenitore del pulsante ha l\'altezza del pulsante, non 0,01em: a capo non sborda sull\'input e sul testo d\'aiuto', () => {
    mockPointer(true);
    mount();
    const adornment = document.querySelector('.MuiInputAdornment-root');
    expect(adornment).not.toBeNull();
    expect(getComputedStyle(adornment).height).toBe('auto');
    // e `max-height: 2em` di MUI no: a 125% il pulsante (46 px) è più alto di 2em (40 px) e sbordava di 3 px sopra e sotto
    expect(getComputedStyle(adornment).maxHeight).toBe('none');
  });

  it('l\'input tiene la scatola di MUI: con border-box la sua altezza fissa mangia il rientro e il campo si schiaccia a 22 px', () => {
    mockPointer(true);
    mount();
    const input = document.querySelector('input');
    expect(getComputedStyle(input).boxSizing).not.toBe('border-box');
  });

  it('chi passa il suo sx al campo lo tiene: le regole si sommano', () => {
    mockPointer(true);
    render(
      <DateLocalization>
        <LabeledDatePicker label="Data" value={null} onChange={() => {}} slotProps={{ textField: { sx: { '& .MuiInputLabel-root': { color: 'red' } } } }} />
      </DateLocalization>,
    );
    const input = screen.getByRole('textbox');
    expect(getComputedStyle(input.closest('.MuiOutlinedInput-root')).flexWrap).toBe('wrap');
  });
});
