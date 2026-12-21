/**
 * Départ sans clic d'un flux de connexion (`?silent=1`).
 *
 * Ce que ces tests verrouillent : le paramètre est un opt-in STRICT. Sans lui,
 * et pour tout autre fournisseur que Google, le départ reste celui de toujours
 * (`prompt=select_account`) — les installations qui ne reçoivent personne d'un
 * portail ne voient aucune différence.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildTestApp } from './helpers.js';
import { resetDiscoveryCache } from '../lib/auth/oidcClient.js';
import { PROVIDERS } from '../lib/auth/providers.js';
import { isPageNavigation, silentStartMode } from '../lib/auth/silentStart.js';

const NAVIGATION = { 'sec-fetch-mode': 'navigate', accept: 'text/html,application/xhtml+xml' };

describe('isPageNavigation', () => {
  it('reconnaît une navigation à Sec-Fetch-Mode', () => {
    expect(isPageNavigation({ method: 'GET', headers: { 'sec-fetch-mode': 'navigate' } })).toBe(
      true,
    );
    expect(isPageNavigation({ method: 'get', headers: { 'sec-fetch-mode': ' Navigate ' } })).toBe(
      true,
    );
  });

  it('refuse un appel de script, même s il prétend vouloir du HTML', () => {
    // Sec-Fetch-Mode est posé par le navigateur, pas par le script : quand il
    // est là, lui seul fait foi.
    for (const mode of ['cors', 'no-cors', 'same-origin', 'websocket']) {
      expect(
        isPageNavigation({
          method: 'GET',
          headers: { 'sec-fetch-mode': mode, accept: 'text/html' },
        }),
      ).toBe(false);
    }
  });

  it('sans Sec-Fetch-Mode, se rabat sur un Accept qui demande du HTML', () => {
    expect(isPageNavigation({ method: 'GET', headers: { accept: 'text/html,*/*;q=0.8' } })).toBe(
      true,
    );
    expect(isPageNavigation({ method: 'GET', headers: { accept: 'application/json' } })).toBe(
      false,
    );
    expect(isPageNavigation({ method: 'GET', headers: { accept: '*/*' } })).toBe(false);
    expect(isPageNavigation({ method: 'GET', headers: {} })).toBe(false);
  });

  it('refuse tout ce qui n est pas un GET', () => {
    for (const method of ['POST', 'HEAD', 'PUT', '', undefined]) {
      expect(isPageNavigation({ method, headers: NAVIGATION })).toBe(false);
    }
    expect(isPageNavigation()).toBe(false);
  });
});

describe('silentStartMode', () => {
  const ask = (overrides = {}) =>
    silentStartMode({
      provider: PROVIDERS.google,
      query: { silent: '1' },
      method: 'GET',
      headers: NAVIGATION,
      ...overrides,
    });

  it('sans clic : Google, `silent=1`, navigation de page', () => {
    expect(ask()).toBe('silent');
  });

  it('opt-in strict : seule la valeur exacte `1` compte', () => {
    for (const silent of [undefined, '', '0', 'true', 'yes', 1, ['1'], '1 ']) {
      expect(ask({ query: { silent } })).toBe('manual');
    }
    expect(ask({ query: undefined })).toBe('manual');
    expect(ask({ query: {} })).toBe('manual');
  });

  it('Entra ignore le paramètre : son départ ne change sur aucune installation', () => {
    expect(ask({ provider: PROVIDERS.entra })).toBe('manual');
    expect(ask({ provider: undefined })).toBe('manual');
    expect(ask({ provider: { silentStart: 'oui' } })).toBe('manual');
  });

  it('refuse un départ sans clic demandé par un script', () => {
    expect(ask({ headers: { 'sec-fetch-mode': 'cors', accept: 'text/html' } })).toBe('refused');
    expect(ask({ headers: { accept: 'application/json' } })).toBe('refused');
    expect(ask({ headers: {} })).toBe('refused');
    expect(ask({ method: 'POST' })).toBe('refused');
  });

  it('un script sans `silent=1` garde le départ de toujours, pas un refus', () => {
    expect(ask({ query: {}, headers: { 'sec-fetch-mode': 'cors' } })).toBe('manual');
  });
});

describe('départ du flux, sur l API', () => {
  const GOOGLE_AUTH = 'https://accounts.google.test/auth';
  const ENTRA_DISCOVERY =
    'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0/.well-known/openid-configuration';
  const ENTRA_AUTH = 'https://login.microsoftonline.test/tenant-id/oauth2/v2.0/authorize';

  const settings = [
    {
      key: 'auth',
      google: { enabled: true, clientId: 'client-abc', clientSecret: 'secret' },
      entra: {
        enabled: true,
        clientId: 'entra-client',
        clientSecret: 'secret',
        discoveryUrl: ENTRA_DISCOVERY,
      },
      allowedDomains: ['client.fr'],
    },
  ];

  /** Découverte factice : seul le départ est joué ici, jamais l'échange. */
  const discovery = () =>
    vi.fn(async (url) => ({
      ok: true,
      json: async () => ({
        authorization_endpoint: String(url).includes('microsoftonline') ? ENTRA_AUTH : GOOGLE_AUTH,
        token_endpoint: 'https://idp.test/token',
        userinfo_endpoint: 'https://idp.test/userinfo',
      }),
    }));

  const start = (app, url, headers = NAVIGATION) => app.inject({ method: 'GET', url, headers });

  beforeEach(() => {
    resetDiscoveryCache();
    vi.stubGlobal('fetch', discovery());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDiscoveryCache();
  });

  it('sans `silent`, le bouton garde le sélecteur de compte', async () => {
    const { app } = buildTestApp({ seed: { appSettings: settings } });
    const res = await start(app, '/api/auth/google/start');
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe(GOOGLE_AUTH);
    expect(url.searchParams.get('prompt')).toBe('select_account');
  });

  it('`silent=1` en navigation : même flux, sans aucun `prompt`', async () => {
    const { app } = buildTestApp({ seed: { appSettings: settings } });
    const res = await start(app, '/api/auth/google/start?silent=1');
    expect(res.statusCode).toBe(302);

    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe(GOOGLE_AUTH);
    expect(url.searchParams.has('prompt')).toBe(false);
    // Le reste du flux est intact : state lié au navigateur, PKCE.
    const state = /mybrief_oauth=([^;]*)/.exec(String(res.headers['set-cookie']))?.[1];
    expect(state).toBeTruthy();
    expect(url.searchParams.get('state')).toBe(state);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('`silent=1` par un script : écran de connexion, jamais l IdP, aucun state émis', async () => {
    const { app } = buildTestApp({ seed: { appSettings: settings } });
    for (const headers of [
      { 'sec-fetch-mode': 'cors', accept: 'text/html' },
      { accept: 'application/json' },
      {},
    ]) {
      const res = await start(app, '/api/auth/google/start?silent=1', headers);
      expect(res.statusCode).toBe(302);
      // `/signin` nu : pas de signal du portail, donc pas de nouveau départ.
      expect(res.headers.location).toBe('/signin');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('un refus de Google mène à l écran de connexion, sans signal de relance', async () => {
    const { app } = buildTestApp({ seed: { appSettings: settings } });
    const started = await start(app, '/api/auth/google/start?silent=1');
    const state = /mybrief_oauth=([^;]*)/.exec(String(started.headers['set-cookie']))?.[1];

    for (const [error, slug] of [
      ['access_denied', 'google_cancelled'],
      ['interaction_required', 'google_failed'],
    ]) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?error=${error}&state=${state}`,
        headers: { cookie: `mybrief_oauth=${state}` },
      });
      expect(res.headers.location).toBe(`/signin?error=${slug}`);
      expect(res.headers.location).not.toContain('sso=');
      expect(String(res.headers['set-cookie'])).not.toContain('mybrief_sess=');
    }
  });

  it('Google désactivé : `silent=1` ne contourne rien', async () => {
    const { app } = buildTestApp({
      seed: { appSettings: [{ key: 'auth', google: { enabled: false } }] },
    });
    const res = await start(app, '/api/auth/google/start?silent=1');
    expect(res.headers.location).toBe('/signin?error=google_disabled');
  });

  it('Entra : `silent=1` est ignoré, le sélecteur de compte reste', async () => {
    const { app } = buildTestApp({ seed: { appSettings: settings } });
    for (const url of ['/api/auth/entra/start', '/api/auth/entra/start?silent=1']) {
      const res = await start(app, url);
      const target = new URL(res.headers.location);
      expect(target.origin + target.pathname).toBe(ENTRA_AUTH);
      expect(target.searchParams.get('prompt')).toBe('select_account');
    }
  });
});
