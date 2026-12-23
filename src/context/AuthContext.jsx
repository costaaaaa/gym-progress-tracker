import { createContext, useState, useEffect, useContext, useCallback, useRef } from 'react';
import { API_BASE_URL } from '../config';
import i18n from '../i18n';
import { currentTimeZone } from '../utils/workoutTime';
import { loginWithNext } from '../utils/safeNext';
import { isAuthPath } from '../i18n/paths';
import { DEFAULT_WEIGHT_UNIT, isWeightUnit } from '../utils/weightUnit';
import { isPlainObject } from '../utils/isPlainObject';
import { isBackendUrl, requestTimeoutMs } from '../utils/requestTimeout';

// Crea il contesto di autenticazione
const AuthContext = createContext(null);

// Login dopo una sessione scaduta: poi si torna alla pagina in cui si era
// (non a login o registrazione, da cui il login riporterebbe al login)
const loginAfterExpiry = () => (isAuthPath(window.location.pathname) ? '/login' : loginWithNext(window.location));

// Stato della conferma dell'email, da user/read.php. Un server senza i campi nuovi vale «confermata».
const emailStateFrom = (data) => ({
  verified: data.email_verified !== false,
  email: data.email ?? null,
  pendingEmail: data.pending_email ?? null,
  deadline: data.email_verification?.deadline ?? null,
  blocked: data.email_verification?.blocked === true,
  daysLeft: data.email_verification?.days_left ?? null,
  // Messaggio del server dell'ultima conferma (vedi refreshEmailState); sempre presente, vuoto se non c'è
  outcome: '',
});

// Attesa prima del secondo tentativo di leggere lo stato dell'email all'accesso
const LOGIN_RETRY_MS = 5000;

// Annulla il secondo tentativo di lettura dell'accesso: il timer già partito e quello che la prima lettura, ancora in corso, farebbe partire
const cancelLoginRetry = (retry) => {
  retry.session += 1;
  clearTimeout(retry.timer);
};

// Scrive la copia dell'utente in localStorage e restituisce lo stesso valore, da usare dentro setUser: tutte le modifiche passano da qui
const cacheUser = (next) => {
  localStorage.setItem('user', JSON.stringify(next));
  return next;
};

// Provider che avvolgerà l'applicazione
export const AuthProvider = ({ children }) => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // null finché non è stato letto
  const [emailState, setEmailState] = useState(null);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const refreshing = useRef(null);
  // Numero dell'ultima rilettura partita: solo quella scrive lo stato (una più vecchia, risolta dopo, non copre la nuova)
  const lastRead = useRef(0);
  // Numero dell'ultima lettura già partita quando i moduli sono stati salvati: le letture fino a quel numero hanno i moduli di prima
  const modulesSavedAt = useRef(0);
  // Lo stesso per la visibilità nei gruppi
  const groupVisibilitySavedAt = useRef(0);
  // E per il layout della Home
  const homeLayoutSavedAt = useRef(0);
  // E per gli strumenti della serie (timer di recupero compreso)
  const focusToolsSavedAt = useRef(0);
  // E per i dischi (preferenze e scelte dei bilancieri)
  const platesSavedAt = useRef(0);

  // Numero delle letture di read.php riuscite (anche se superate da una più nuova): il secondo tentativo dell'accesso non parte se nel frattempo ne è riuscita una
  const readsOk = useRef(0);
  // Secondo tentativo di lettura dell'accesso: numero dell'accesso in corso (cambia a ogni accesso e a ogni uscita) e timer
  const loginRetry = useRef({ session: 0, timer: null });

  // Rilegge lo stato della conferma. Non fa mai uscire l'utente: se la lettura non riesce, resta lo stato di prima (o quello che `known` ha scritto).
  // Torna true se la lettura è riuscita (success), false se no.
  // `outcome`: il messaggio del server quando la conferma ha anche deciso il codice di registrazione («Plus attivo
  // fino al…»); resta solo nello stato letto adesso e sparisce alla rilettura successiva.
  // `known`: i campi dello stato che la risposta di un'operazione riuscita (conferma, cambio o annullamento) ha già
  // detto. Si scrivono subito, sopra lo stato di adesso, e poi parte sempre una lettura nuova (anche con una già in
  // corso e anche senza messaggio): se riesce vale quello che dice il server, se fallisce resta quello che la risposta
  // ha detto. Ogni scrittura riparte dallo stato senza `tierAfterConfirm`: resta solo se `known` lo porta. Senza uno
  // stato già letto si scrive solo quando `known` dice se l'email è confermata (`verified`): per il resto non si
  // saprebbe da dove partire (scadenza, giorni rimasti) e si lascia alla rilettura.
  const refreshEmailState = useCallback((arg, known) => {
    // Usato anche come gestore di click: solo una stringa è un messaggio
    const outcome = typeof arg === 'string' ? arg : '';
    if (refreshing.current && typeof arg !== 'string' && !known) return refreshing.current;
    // Una lettura già in corso potrebbe essere precedente alla conferma: con un messaggio o con `known` se ne fa una nuova e la vecchia non scrive più
    // (se la nuova fallisce resta quello che la risposta ha detto, o lo stato di prima: lo sistema la rilettura successiva)
    const mine = ++lastRead.current;
    if (known) {
      setEmailState((prev) => {
        const base = prev ?? ('verified' in known ? emailStateFrom({}) : null);
        return base ? { ...base, tierAfterConfirm: undefined, ...known, outcome } : prev;
      });
    }
    const run = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}api/user/read.php`, { method: 'GET', credentials: 'include' });
        if (!response.ok) return false;
        const data = await response.json();
        if (data.success) readsOk.current += 1;
        if (data.success && mine === lastRead.current) {
          setEmailState({ ...emailStateFrom(data), outcome });
          // Campi di user riletti da read.php: il login risponde senza l'unità di peso (i moduli li porta già), senza la visibilità nei gruppi e senza gli strumenti della serie.
          // I moduli di una lettura partita prima dell'ultimo salvataggio dei moduli sono vecchi: non lo sovrascrivono.
          // Gli oggetti (modules, group_visibility, focus_tools, plate_setup, exercise_bars) passano da isPlainObject: se non lo sono, il server è vecchio o la risposta è rovinata e non si tocca nulla
          const fresh = {};
          if (isWeightUnit(data.weight_unit)) fresh.weight_unit = data.weight_unit;
          if (mine > modulesSavedAt.current) {
            if (isPlainObject(data.modules)) fresh.modules = data.modules;
            if (typeof data.modules_chosen === 'boolean') fresh.modules_chosen = data.modules_chosen;
            // La proposta di un modulo (una chiave o null) cambia con la risposta, come i moduli
            if (typeof data.module_offer === 'string' || data.module_offer === null) fresh.module_offer = data.module_offer;
          }
          if (mine > groupVisibilitySavedAt.current && isPlainObject(data.group_visibility)) fresh.group_visibility = data.group_visibility;
          // Strumenti della serie: un oggetto e un booleano, altro è una risposta rovinata e non si tocca; una lettura partita prima dell'ultimo salvataggio ha quelli di prima
          if (mine > focusToolsSavedAt.current) {
            if (isPlainObject(data.focus_tools)) fresh.focus_tools = data.focus_tools;
            if (typeof data.rest_timer_enabled === 'boolean') fresh.rest_timer_enabled = data.rest_timer_enabled;
          }
          // Layout della Home: un elenco, o null (mai personalizzato); altro è una risposta rovinata e non si tocca (lo sistema effectiveLayout)
          // Una lettura partita prima dell'ultimo salvataggio del layout ha quello di prima: non lo sovrascrive
          if (mine > homeLayoutSavedAt.current && (Array.isArray(data.home_layout) || data.home_layout === null)) fresh.home_layout = data.home_layout;
          // Dischi: le preferenze (differenze, o null = predefinite) e la mappa esercizio → bilanciere; altro è una risposta rovinata e non si tocca
          if (mine > platesSavedAt.current) {
            if (isPlainObject(data.plate_setup) || data.plate_setup === null) fresh.plate_setup = data.plate_setup;
            if (isPlainObject(data.exercise_bars)) fresh.exercise_bars = data.exercise_bars;
          }
          setUser((prev) => {
            if (!prev) return prev;
            const changed = Object.keys(fresh).some((key) => JSON.stringify(prev[key]) !== JSON.stringify(fresh[key]));
            return changed ? cacheUser({ ...prev, ...fresh }) : prev;
          });
        }
        return data.success === true;
      } catch (error) {
        console.error('Errore lettura stato email:', error);
        return false;
      } finally {
        if (refreshing.current === run) refreshing.current = null;
      }
    })();
    refreshing.current = run;
    return run;
  }, []);

  // Il promemoria all'apertura dell'app si valuta una volta sola per apertura (per caricamento della pagina)
  const reminderClaimed = useRef(false);
  const claimEmailReminder = useCallback(() => {
    if (reminderClaimed.current) return false;
    reminderClaimed.current = true;
    return true;
  }, []);

  const openEmailDialog = useCallback(() => setEmailDialogOpen(true), []);
  const closeEmailDialog = useCallback(() => setEmailDialogOpen(false), []);

  useEffect(() => {
    const verifySession = async () => {
      try {
        const loggedIn = localStorage.getItem('isLoggedIn') === 'true';
        if (!loggedIn) {
          setLoading(false);
          return;
        }

        const response = await fetch(`${API_BASE_URL}api/user/read.php`, {
          method: 'GET',
          credentials: 'include'
        });

        if (!response.ok) {
          throw new Error('Sessione non valida');
        }

        const userData = await response.json();
        if (userData.success) {
          setUser(userData);
          setEmailState(emailStateFrom(userData));
          setIsLoggedIn(true);
        } else {
          throw new Error('Validazione fallita');
        }
      } catch (error) {
        console.error('Errore verifica sessione:', error);
        endSession(loginAfterExpiry());
      } finally {
        setLoading(false);
      }
    };
    verifySession();
  }, []);

  // Funzione di login
  const login = (userData) => {
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('isLoggedIn', 'true');
    setIsLoggedIn(true);
    setUser(userData);
    // Il login risponde con id, username, lingua e moduli: lo stato della conferma si legge subito.
    // Se la lettura non riesce, un solo secondo tentativo dopo 5 secondi (niente testo a schermo): non parte se
    // intanto si è usciti o un'altra lettura è riuscita
    cancelLoginRetry(loginRetry.current);
    const session = loginRetry.current.session;
    const readsBefore = readsOk.current;
    refreshEmailState().then((ok) => {
      if (ok || session !== loginRetry.current.session) return;
      loginRetry.current.timer = setTimeout(() => {
        if (readsOk.current === readsBefore) refreshEmailState();
      }, LOGIN_RETRY_MS);
    });
  };

  // Allo smontaggio il secondo tentativo dell'accesso non parte più
  useEffect(() => () => cancelLoginRetry(loginRetry.current), []);

  // Chiude la sessione e porta al login
  const endSession = async (loginUrl) => {
    // L'uscita annulla il secondo tentativo di lettura dell'accesso
    cancelLoginRetry(loginRetry.current);
    try {
      // Chiamata al backend per distruggere la sessione
      await fetch(`${API_BASE_URL}api/user/logout.php`, {
        method: 'POST',
        credentials: 'include'
      });
    } catch (error) {
      console.error('Errore durante il logout dal server:', error);
    } finally {
      // In ogni caso, puliamo lo stato locale
      localStorage.removeItem('user');
      localStorage.removeItem('isLoggedIn');
      setIsLoggedIn(false);
      setUser(null);
      setEmailState(null);
      setEmailDialogOpen(false);
      // Reindirizzamento alla pagina di login
      window.location.href = loginUrl;
    }
  };

  // Logout scelto dall'utente
  const logout = () => endSession('/login');

  // Intercetta le chiamate fetch per gestire sessioni scadute
  useEffect(() => {
    const originalFetch = window.fetch;
    
    window.fetch = async (...args) => {
      // fetch accetta anche URL e Request: l'indirizzo si legge in tutti i casi
      const requestUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url ?? String(args[0]));
      // Lingua dell'interfaccia per i messaggi del server
      const target = new URL(requestUrl, window.location.origin);
      const isOurApi = isBackendUrl(target);
      // Tempo massimo (utils/requestTimeout.js), letto sugli argomenti originali: null = nessun limite
      const timeoutMs = requestTimeoutMs(target, args[0], args[1]);
      if (isOurApi) {
        const [input, init] = args;
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (!headers.has('X-Locale')) headers.set('X-Locale', i18n.language);
        // Fuso del dispositivo: "oggi" e "questa settimana" si contano dove si trova l'utente
        const timeZone = currentTimeZone();
        if (timeZone && !headers.has('X-Timezone')) headers.set('X-Timezone', timeZone);
        // Un Request si ricostruisce (metodo e corpo si ereditano), non si può modificare
        args = input instanceof Request ? [new Request(input, { ...init, headers })] : [input, { ...init, headers }];
      }
      // Il timer si ferma quando fetch si risolve, cioè arrivano le intestazioni: una risposta lenta a scaricarsi
      // non viene tagliata
      let timer;
      if (timeoutMs !== null) {
        const controller = new AbortController();
        timer = setTimeout(() => controller.abort(new DOMException(`Nessuna risposta in ${timeoutMs / 1000} secondi`, 'TimeoutError')), timeoutMs);
        // Qui il primo argomento non è mai un Request (la regola gli dà null): il signal può stare in init
        args = [args[0], { ...args[1], signal: controller.signal }];
      }
      let response;
      try {
        response = await originalFetch(...args);
      } finally {
        clearTimeout(timer);
      }
      // Se 401 Unauthorized e non è una chiamata di login o verifica sessione
      if (response.status === 401 && 
          localStorage.getItem('isLoggedIn') === 'true' && 
          !requestUrl.includes('login.php') && 
          !requestUrl.includes('api/user/read.php')) {
        endSession(loginAfterExpiry());
      }
      // Scadenza dei 7 giorni passata a pagina aperta: 403 (mai 401), si rilegge lo stato e il layout mostra
      // la schermata di conferma. Non è una sessione scaduta: nessuna uscita.
      if (response.status === 403 &&
          isOurApi &&
          localStorage.getItem('isLoggedIn') === 'true' &&
          !requestUrl.includes('api/user/read.php')) {
        response.clone().json().then((body) => {
          if (body?.code === 'email_unverified') refreshEmailState();
        }).catch(() => {});
      }
      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, [refreshEmailState]);

  // Aggiorna campi dell'utente già salvati sul server (es. la lingua)
  const updateUser = (patch) => {
    if ('modules' in patch || 'modules_chosen' in patch || 'module_offer' in patch) modulesSavedAt.current = lastRead.current;
    if ('home_layout' in patch) homeLayoutSavedAt.current = lastRead.current;
    if ('group_visibility' in patch) groupVisibilitySavedAt.current = lastRead.current;
    if ('focus_tools' in patch || 'rest_timer_enabled' in patch) focusToolsSavedAt.current = lastRead.current;
    if ('plate_setup' in patch || 'exercise_bars' in patch) platesSavedAt.current = lastRead.current;
    // Senza utente (risposta arrivata dopo l'uscita) non si rimette in cache un utente a metà
    setUser((prev) => (prev ? cacheUser({ ...prev, ...patch }) : prev));
  };

  // Unità di peso dell'account: kg finché non è letta e da sloggati
  const weightUnit = isWeightUnit(user?.weight_unit) ? user.weight_unit : DEFAULT_WEIGHT_UNIT;

  // Valore fornito dal context
  const authContextValue = {
    isLoggedIn,
    user,
    weightUnit,
    login,
    logout,
    updateUser,
    loading,
    emailState,
    refreshEmailState,
    emailDialogOpen,
    openEmailDialog,
    closeEmailDialog,
    claimEmailReminder
  };

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
};

// Hook personalizzato per utilizzare il contesto
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve essere usato all\'interno di un AuthProvider');
  }
  return context;
};



export default AuthContext;