import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';

const api = vi.hoisted(() => ({
  fetchAuthConfig: vi.fn(),
  fetchSession: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../services/authApi.js', () => api);

const { registerAuthFailureHandler } = vi.hoisted(() => ({ registerAuthFailureHandler: vi.fn() }));
vi.mock('../utils/httpErrorHandler.js', () => ({ registerAuthFailureHandler }));

const {
  auth,
  canGenerateInfographic,
  initAuth,
  bootstrapAuth,
  signIn,
  signOut,
  signedOut,
  setUserFromInit,
  clearPasswordChangeRequirement,
} = await import('./auth.js');

const USER = {
  email: 'a@b.fr',
  name: 'A',
  role: 'user',
  mustChangePassword: false,
  authMode: 'password',
};

describe('store d authentification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.set({
      status: 'unknown',
      user: null,
      capabilities: { passwordPolicy: { minLength: 10 } },
    });
  });

  it('démarre en « unknown » — l écran de connexion ne doit pas clignoter au boot', () => {
    expect(get(auth).status).toBe('unknown');
  });

  it('bootstrapAuth adopte les capacités du serveur et la session', async () => {
    api.fetchAuthConfig.mockResolvedValue({
      ok: true,
      data: { oidcEnabled: false, passwordResetEnabled: true },
    });
    api.fetchSession.mockResolvedValue({ ok: true, data: { authenticated: true, user: USER } });

    expect(await bootstrapAuth()).toBe(true);
    const state = get(auth);
    expect(state.status).toBe('authenticated');
    expect(state.user).toEqual(USER);
    expect(state.capabilities.oidcEnabled).toBe(false);
    expect(state.capabilities.passwordResetEnabled).toBe(true);
    // La politique par défaut reste en place quand le serveur ne la renvoie pas.
    expect(state.capabilities.passwordPolicy.minLength).toBe(10);
  });

  it('bootstrapAuth sans session native reste « unknown », jamais « signed_out »', async () => {
    api.fetchAuthConfig.mockResolvedValue({ ok: true, data: {} });
    api.fetchSession.mockResolvedValue({ ok: true, data: { authenticated: false } });
    expect(await bootstrapAuth()).toBe(false);
    // NON-RÉGRESSION : /api/auth/session est servi par un routeur qui efface
    // les en-têtes d'identité — il ne voit JAMAIS une session OIDC. Conclure
    // « signed_out » ici afficherait l'écran de connexion à un utilisateur SSO
    // valide et l'application ne chargerait jamais son historique. C'est
    // /api/init qui tranche.
    expect(get(auth).status).toBe('unknown');
    expect(get(auth).user).toBe(null);
  });

  it('un serveur injoignable laisse des capacités sûres plutôt que rien', async () => {
    api.fetchAuthConfig.mockResolvedValue({ ok: false, data: { error: 'network' } });
    api.fetchSession.mockResolvedValue({ ok: false, data: { error: 'network' } });
    await bootstrapAuth();
    // Sans ces défauts, l'écran de connexion n'afficherait NI le formulaire NI
    // le bouton SSO : l'utilisateur serait bloqué.
    expect(get(auth).capabilities.passwordLoginEnabled).toBe(true);
    expect(get(auth).capabilities.oidcEnabled).toBe(true);
  });

  it('signIn propage le slug d erreur du serveur sans authentifier', async () => {
    api.login.mockResolvedValue({ ok: false, data: { error: 'invalid_credentials' } });
    expect(await signIn('a@b.fr', 'faux')).toEqual({
      ok: false,
      error: 'invalid_credentials',
      retryAfter: undefined,
    });
    expect(get(auth).user).toBe(null);
  });

  it('signIn réussi renseigne l utilisateur', async () => {
    api.login.mockResolvedValue({ ok: true, data: { user: USER } });
    expect(await signIn('a@b.fr', 'bon')).toEqual({ ok: true });
    expect(get(auth)).toMatchObject({ status: 'authenticated', user: USER });
  });

  it('signOut signale à l appelant s il doit faire le RP-logout OIDC', async () => {
    api.logout.mockResolvedValue({ ok: true, data: {} });

    setUserFromInit({ ...USER, authMode: 'password' });
    expect(await signOut()).toEqual({ oidc: false });
    expect(get(auth).status).toBe('signed_out');

    setUserFromInit({ ...USER, authMode: 'oidc' });
    expect(await signOut()).toEqual({ oidc: true });
  });

  it('initAuth branche le point de sortie qui remplace le rebond vers l IdP', () => {
    initAuth();
    expect(registerAuthFailureHandler).toHaveBeenCalledTimes(1);

    // Le handler enregistré doit basculer le store, pas naviguer.
    setUserFromInit(USER);
    const handler = registerAuthFailureHandler.mock.calls[0][0];
    handler('http-401');
    expect(get(auth).status).toBe('signed_out');
  });

  it('clearPasswordChangeRequirement lève le verrou sans perdre l utilisateur', () => {
    setUserFromInit({ ...USER, mustChangePassword: true });
    clearPasswordChangeRequirement();
    expect(get(auth).user).toMatchObject({ email: USER.email, mustChangePassword: false });
  });

  it('signedOut vide l utilisateur', () => {
    setUserFromInit(USER);
    signedOut();
    expect(get(auth)).toMatchObject({ status: 'signed_out', user: null });
  });
});

/**
 * Le câblage du départ sans clic. La décision elle-même est testée en table
 * dans utils/silentSso.test.js ; ici, ce qu'elle déclenche — et surtout ce
 * qu'elle ne déclenche PAS.
 */
describe('arrivée depuis un portail (?sso=google)', () => {
  const SILENT_START = '/api/auth/google/start?silent=1';
  let replace;
  let replaceState;
  let stored;
  /** Adresse de la page, telle que `replaceState` la laisse. */
  let address;

  /** Ouvre la page à cette adresse et rend le gestionnaire de perte de session. */
  function arrive(search, { googleEnabled = true, hash = '' } = {}) {
    address = `/${search}${hash}`;
    vi.stubGlobal('window', {
      location: { pathname: '/', search, hash, replace },
      history: { replaceState },
    });
    auth.set({ status: 'unknown', user: null, capabilities: { googleEnabled } });
    initAuth();
    return registerAuthFailureHandler.mock.calls.at(-1)[0];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    replace = vi.fn();
    replaceState = vi.fn((_state, _title, url) => {
      address = url;
    });
    stored = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key) => (stored.has(key) ? stored.get(key) : null),
      setItem: (key, value) => stored.set(key, String(value)),
      removeItem: (key) => stored.delete(key),
    });
  });

  afterEach(() => {
    // Le filet de `startSilentSso` rend la main : l'état du module repart net.
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('part chez Google par UNE navigation, sans afficher l écran de connexion', () => {
    const sessionLost = arrive('?sso=google');

    sessionLost('http-401');
    expect(replace).toHaveBeenCalledExactlyOnceWith(SILENT_START);
    expect(get(auth).status).toBe('unknown');

    // Les autres requêtes du démarrage échouent elles aussi : ni second
    // départ, ni écran de connexion qui clignote avant la navigation.
    sessionLost('http-401');
    sessionLost('forceReauth');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(get(auth).status).toBe('unknown');
  });

  it('retire le signal de l adresse : un rechargement ne le rejoue pas', () => {
    arrive('?sso=google', { hash: '#config' });
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/#config');
  });

  it('sans signal, rien ne change : écran de connexion, adresse intacte', () => {
    const sessionLost = arrive('');
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('ne part pas si l installation ne propose pas Google', () => {
    const sessionLost = arrive('?sso=google', { googleEnabled: false });
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('un échec revenu de Google affiche l écran, sans repartir', () => {
    const sessionLost = arrive('?sso=google&error=google_cancelled');
    sessionLost('forceReauth');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('« Se déconnecter » affiche l écran de connexion, et y reste', async () => {
    // Arrivée du portail avec une session déjà ouverte, puis déconnexion.
    api.logout.mockResolvedValue({ ok: true, data: {} });
    const sessionLost = arrive('?sso=google');
    setUserFromInit(USER);
    await signOut();
    expect(get(auth).status).toBe('signed_out');

    // La session Google est toujours ouverte, et les requêtes encore en vol
    // reviennent en 401 : rien ne doit repartir chez Google.
    sessionLost('http-401');
    sessionLost('forceReauth');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
    // Un rechargement non plus : l'adresse ne porte plus le signal.
    expect(address).toBe('/');
  });

  it('se déconnecter avant toute session constatée ne repart pas non plus', () => {
    // /api/init en panne (ni session, ni 401) : le signal n'a pas encore servi
    // quand l'écran de connexion s'affiche. Il ne doit pas servir après.
    const sessionLost = arrive('?sso=google');
    signedOut();
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('après une déconnexion, un nouveau clic sur le portail repart chez Google', async () => {
    // Cliquer l'icône du portail, c'est demander à entrer : une déconnexion
    // passée ne doit JAMAIS ramener à l'écran de connexion (règle essayée,
    // puis retirée — cf. utils/silentSso.js).
    api.logout.mockResolvedValue({ ok: true, data: {} });
    arrive('?sso=google');
    setUserFromInit(USER);
    await signOut();

    // Nouvelle arrivée : nouveau chargement de la page, même navigateur.
    arrive('?sso=google')('http-401');
    expect(replace).toHaveBeenCalledExactlyOnceWith(SILENT_START);
    expect(get(auth).status).toBe('unknown');
  });

  it('ne garde rien dans le navigateur', async () => {
    api.logout.mockResolvedValue({ ok: true, data: {} });
    arrive('?sso=google')('http-401');
    setUserFromInit(USER);
    await signOut();
    expect([...stored.keys()]).toEqual([]);
  });

  it('une adresse qui garderait le signal ne le fait pas servir', () => {
    // Sinon le premier rechargement — après une déconnexion, par exemple —
    // repartirait chez Google sans que personne ne revienne du portail.
    replaceState.mockImplementation(() => {
      throw new Error('SecurityError');
    });
    arrive('?sso=google')('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('session déjà ouverte : le signal est oublié, une expiration affiche l écran', async () => {
    // Session native vue par la sonde de démarrage…
    let sessionLost = arrive('?sso=google');
    api.fetchAuthConfig.mockResolvedValue({ ok: true, data: { googleEnabled: true } });
    api.fetchSession.mockResolvedValue({ ok: true, data: { authenticated: true, user: USER } });
    await bootstrapAuth();
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');

    // … ou session du plugin, que seul /api/init constate.
    sessionLost = arrive('?sso=google');
    setUserFromInit({ ...USER, authMode: 'oidc' });
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
    expect(get(auth).status).toBe('signed_out');
  });

  it('le signal ne sert qu une fois par chargement', () => {
    const sessionLost = arrive('?sso=google', { googleEnabled: false });
    sessionLost('http-401');
    // Google activé entre-temps depuis l'administration : trop tard pour CE
    // chargement, l'écran de connexion est déjà affiché.
    auth.update((state) => ({ ...state, capabilities: { googleEnabled: true } }));
    sessionLost('http-401');
    expect(replace).not.toHaveBeenCalled();
  });

  it('pendant le départ, rien n affiche l écran de connexion', async () => {
    // LE clignotement : le gestionnaire de perte de session se tait, mais
    // App.init() appelle `signedOut()` lui-même dès que /api/init est refusé —
    // l'écran apparaissait le temps que la page de Google se charge.
    api.logout.mockResolvedValue({ ok: true, data: {} });
    arrive('?sso=google')('http-401');
    expect(replace).toHaveBeenCalledExactlyOnceWith(SILENT_START);

    signedOut();
    signedOut();
    await signOut();
    vi.advanceTimersByTime(9_999);
    signedOut();
    expect(get(auth)).toMatchObject({ status: 'unknown', user: null });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('filet : si la navigation n aboutit pas, l écran de connexion revient', () => {
    const sessionLost = arrive('?sso=google');
    sessionLost('http-401');
    signedOut(); // avalé : le départ est en vol
    expect(get(auth).status).toBe('unknown');

    // Dix secondes sans que la page soit partie : le filet, lui, n'est pas avalé.
    vi.advanceTimersByTime(10_000);
    expect(get(auth).status).toBe('signed_out');

    // Et tout redevient ordinaire : une connexion, puis une déconnexion ou une
    // session expirée, affichent l'écran aussitôt — sans repartir chez Google.
    setUserFromInit(USER);
    expect(get(auth).status).toBe('authenticated');
    signedOut();
    expect(get(auth)).toMatchObject({ status: 'signed_out', user: null });
    setUserFromInit(USER);
    sessionLost('http-401');
    expect(get(auth).status).toBe('signed_out');
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('hors départ sans clic, `signedOut()` affiche l écran aussitôt, comme avant', async () => {
    api.logout.mockResolvedValue({ ok: true, data: {} });
    const immediately = () => {
      expect(get(auth)).toMatchObject({ status: 'signed_out', user: null });
      expect(replace).not.toHaveBeenCalled();
    };

    // Sans signal — toutes les installations qui ne reçoivent personne d'un portail.
    arrive('');
    setUserFromInit(USER);
    signedOut();
    immediately();

    // Déconnexion volontaire, arrivée du portail avec une session déjà ouverte.
    arrive('?sso=google');
    setUserFromInit(USER);
    await signOut();
    immediately();

    // Signal sans départ : Google n'est pas proposé, puis un échec revenu de l'IdP.
    arrive('?sso=google', { googleEnabled: false })('http-401');
    immediately();
    arrive('?sso=google&error=google_cancelled');
    signedOut();
    immediately();

    // Session expirée bien après l'arrivée : le signal a déjà servi à constater
    // la session, il ne retient plus rien.
    const sessionLost = arrive('?sso=google');
    setUserFromInit(USER);
    vi.advanceTimersByTime(60 * 60 * 1000);
    sessionLost('http-401');
    immediately();
  });
});

describe('canGenerateInfographic', () => {
  const state = (enabled, rights) => ({
    status: 'authenticated',
    user: rights === undefined ? null : { ...USER, rights },
    capabilities: { infographic: { enabled } },
  });

  it('faut l interrupteur de l onglet IA ET le droit tenu des groupes', () => {
    auth.set(state(true, { infographic: true }));
    expect(get(canGenerateInfographic)).toBe(true);
  });

  it('l un sans l autre ne suffit pas, et sans compte non plus', () => {
    auth.set(state(false, { infographic: true }));
    expect(get(canGenerateInfographic)).toBe(false);
    auth.set(state(true, { infographic: false }));
    expect(get(canGenerateInfographic)).toBe(false);
    // Identité d'avant les droits, ou pas encore chargée : refusé.
    auth.set(state(true, {}));
    expect(get(canGenerateInfographic)).toBe(false);
    auth.set(state(true, undefined));
    expect(get(canGenerateInfographic)).toBe(false);
  });
});
