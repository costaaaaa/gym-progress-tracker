import { fieldInRow } from './fieldInRow';

// Avviso con un comando («Riprova», «Più tardi», il pulsante della nota lunga in «Registra allenamento»): se accanto al testo non
// c'è spazio, il comando scende sotto e il testo prende tutta la larghezza (#279, #287). Il comando a capo resta a destra (`margin-left: auto` dell'azione).
// Base 6.25rem (100 px a 100%): poco più di «Connessione» (98,7 px in Inter), la parola più larga dei testi di rete. Nella finestra
// «Aggiungi esercizio» a 390 px, in italiano, accanto a «Riprova» restano 103 px e il testo deve restare accanto (in inglese
// «Try again» è più largo e scende). 34 px = icona (22) + margine (12).
// Non vale per gli avvisi dentro una Snackbar.
export const ALERT_ACTION_SX = {
  flexWrap: 'wrap',
  '& .MuiAlert-message': fieldInRow('min(6.25rem, calc(100% - 34px))'),
};
