// Avviso con un comando («Riprova», «Più tardi»): se accanto al testo non c'è spazio, il comando scende sotto e il testo prende
// tutta la larghezza (#279). La riga va a capo (`flex-wrap`) e il testo ha una base in rem: segue il testo ingrandito e lo spazio
// vero del posto (finestra, card, pagina), non la larghezza dello schermo.
// 6.25rem (100 px a 100%): la parola più larga dei testi misurati è «allenamento.» (100 px, «caricamento» e «Connessione» 98).
// Finché il testo ha almeno quello accanto al comando, l'avviso resta com'era: nella finestra «Aggiungi esercizio» a 390 px
// accanto al comando restano 103 px, e lì il testo deve restare accanto. 34 px sono l'icona (22) e il suo margine (12): il
// testo che va a capo non finisce sotto l'icona. Il comando a capo resta a destra (`margin-left: auto` dell'azione).
// Non vale per gli avvisi dentro una Snackbar.
export const ALERT_ACTION_SX = {
  flexWrap: 'wrap',
  '& .MuiAlert-message': { flex: '1 1 min(6.25rem, calc(100% - 34px))' },
};
