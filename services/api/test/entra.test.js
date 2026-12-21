import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildTestApp,
  createFakeDb,
  userDoc,
  identityHeaders,
  sessionCookieHeaders,
} from './helpers.js';
import { resetDiscoveryCache } from '../lib/auth/oidcClient.js';
import { createSettingsRepo, toPublicSettings } from '../lib/repositories/settings.js';
import { isProviderUsable } from '../lib/auth/providers.js';
import { entraAuthorityOf, entraIdFromClaims } from '../lib/auth/entraTenant.js';
import { createSecretBox, isSealed } from '../lib/crypto/secretBox.js';
import { createUsersRepo } from '../lib/repositories/users.js';

const TENANT = '11111111-2222-3333-4444-555555555555';
const DISCOVERY_URL = `https://login.microsoftonline.com/${TENANT}/v2.0/.well-known/openid-configuration`;
const CLIENT_ID = 'app-registration-client-id';
const CLIENT_SECRET = 'entra-secret-value';
const ISSUER = `https://login.microsoftonline.com/${TENANT}/v2.0`;

/** Claims d'un id_token valide pour le tenant configuré — `sub` aligné sur userinfo. */
const validClaims = (sub) => ({
  aud: CLIENT_ID,
  iss: ISSUER,
  tid: TENANT,
  oid: `oid-de-${sub}`,
  sub,
  exp: Math.floor(Date.now() / 1000) + 3600,
});

const settingsSeed = (overrides = {}) => [
  {
    key: 'auth',
    entra: {
      enabled: true,
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      discoveryUrl: DISCOVERY_URL,
    },
    allowedDomains: ['client.fr'],
    ...overrides,
  },
];

/**
 * id_token tel que le rend le token endpoint. Non signé : l'API ne vérifie pas
 * la signature d'un jeton reçu directement de l'IdP (cf. readIdTokenClaims).
 */
const idToken = (claims) =>
  [{ alg: 'none', typ: 'JWT' }, claims]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .concat('')
    .join('.');

/**
 * Entra factice. Volontairement SANS `email_verified` : l'annuaire ne publie pas
 * ce claim, et l'exiger refuserait toutes les connexions en production.
 *
 * `profile` est la réponse de `userinfo` — qui chez Microsoft ne porte JAMAIS
 * `preferred_username` ni `upn` : ceux-là passent par `idClaims`, l'id_token.
 * `idClaims` COMPLÈTE un id_token valide du tenant (cf. validClaims) ;
 * `withIdToken: false` n'en rend aucun.
 */
function mockEntra({
  profile = { sub: 'oid-42', email: 'nouveau@client.fr', name: 'Nouveau' },
  idClaims = {},
  withIdToken = true,
  tokenStatus = 200,
  discoveryStatus = 200,
} = {}) {
  const claims = { ...validClaims(profile.sub), ...idClaims };
  return vi.fn(async (url) => {
    const target = String(url);
    if (target.includes('.well-known/openid-configuration')) {
      if (discoveryStatus !== 200)
        return { ok: false, status: discoveryStatus, json: async () => ({}) };
      return {
        ok: true,
        json: async () => ({
          authorization_endpoint: `https://login.microsoftonline.test/${TENANT}/oauth2/v2.0/authorize`,
          token_endpoint: `https://login.microsoftonline.test/${TENANT}/oauth2/v2.0/token`,
          userinfo_endpoint: 'https://graph.microsoft.test/oidc/userinfo',
        }),
      };
    }
    if (target.includes('/token')) {
      return {
        ok: tokenStatus === 200,
        status: tokenStatus,
        json: async () => ({
          access_token: 'at-entra',
          ...(withIdToken ? { id_token: idToken(claims) } : {}),
        }),
      };
    }
    if (target.includes('/userinfo')) return { ok: true, json: async () => profile };
    throw new Error(`URL inattendue: ${target}`);
  });
}

async function startFlow(app, url = '/api/auth/entra/start') {
  const res = await app.inject({ method: 'GET', url });
  const state = /mybrief_oauth=([^;]*)/.exec(String(res.headers['set-cookie']))?.[1] || '';
  return { res, state, location: res.headers.location };
}

/** Le retour passe par l'URI HÉRITÉE du plugin, hors du préfixe /api. */
function callback(app, { state, cookieState, code = 'code-entra', error } = {}) {
  const params = new URLSearchParams();
  if (state) params.set('state', state);
  if (code) params.set('code', code);
  if (error) params.set('error', error);
  return app.inject({
    method: 'GET',
    url: `/oauth2/callback?${params.toString()}`,
    headers: cookieState === null ? {} : { cookie: `mybrief_oauth=${cookieState ?? state}` },
  });
}

/** Adresse du compte connecté par le cookie que pose le callback — la preuve de bout en bout. */
async function sessionEmail(app, res) {
  const token = /mybrief_sess=([^;]*)/.exec(String(res.headers['set-cookie']))?.[1];
  if (!token) return null;
  const session = await app.inject({
    method: 'GET',
    url: '/api/auth/session',
    headers: sessionCookieHeaders(token),
  });
  return session.json().user?.email || null;
}

describe('flux OIDC Entra ID', () => {
  beforeEach(() => {
    resetDiscoveryCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDiscoveryCache();
  });

  it("part vers le tenant et REPREND l'URI de redirection du plugin", async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { res, state, location } = await startFlow(app);
    expect(res.statusCode).toBe(302);

    const url = new URL(location);
    expect(url.pathname).toContain(`/${TENANT}/oauth2/v2.0/authorize`);
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe(state);
    // Contrat non négociable : cette URI est celle déjà enregistrée côté Entra,
    // et nous n'avons pas les droits pour en déclarer une autre.
    const redirectUri = url.searchParams.get('redirect_uri');
    expect(redirectUri.endsWith('/oauth2/callback')).toBe(true);
    expect(redirectUri).not.toContain('/api/');
    expect(location).not.toContain('code_verifier');
  });

  it('ouvre une session sans exiger email_verified', async () => {
    // Entra ne publie pas ce claim : l'exiger casserait toutes les connexions.
    vi.stubGlobal('fetch', mockEntra());
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    const res = await callback(app, { state });

    expect(res.headers.location).toBe('/');
    expect(String(res.headers['set-cookie'])).toContain('mybrief_sess=');
    const created = db.data.get('user').find((u) => u.emailLower === 'nouveau@client.fr');
    expect(created.authProviders).toEqual(['entra']);
    expect(created.passwordHash).toBeUndefined();
  });

  it('ne garde pas la photo Graph, et laisse en place celle de Google', async () => {
    // Le `picture` d'Entra exige un jeton : un <img> ne l'afficherait jamais.
    const google = 'https://lh3.googleusercontent.com/a/photo';
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: {
          sub: 'oid-42',
          email: 'nouveau@client.fr',
          picture: 'https://graph.microsoft.com/v1.0/me/photo/$value',
        },
      }),
    );
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('nouveau@client.fr', { picture: google })],
      },
    });

    const { state } = await startFlow(app);
    await callback(app, { state });
    expect(db.data.get('user')[0].picture).toBe(google);
  });

  it("connecte par l'identifiant de connexion un compte sans adresse dans l'annuaire", async () => {
    // Régression : `userinfo` ne porte jamais preferred_username chez Microsoft.
    // Le repli ne lisait que lui, et un tel compte ne pouvait pas entrer malgré
    // un domaine autorisé. C'est le mapping du compose Fabrikam.
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-7', name: 'Jean' },
        idClaims: { aud: CLIENT_ID, sub: 'oid-7', preferred_username: 'Jean.Dupont@Client.fr' },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    const res = await callback(app, { state });

    expect(res.headers.location).toBe('/');
    expect(await sessionEmail(app, res)).toBe('Jean.Dupont@Client.fr');
    const created = db.data.get('user').find((u) => u.emailLower === 'jean.dupont@client.fr');
    expect(created).toMatchObject({ role: 'user', name: 'Jean', authProviders: ['entra'] });
  });

  it('refuse un id_token destiné à une autre application', async () => {
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-7' },
        idClaims: { aud: 'autre-application', sub: 'oid-7', preferred_username: 'jean@client.fr' },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    // Jeton écarté par readIdTokenClaims ⇒ plus d'identité Entra ⇒ refus.
    expect((await callback(app, { state })).headers.location).toBe('/signin?error=sso_failed');
    expect(db.data.get('user') || []).toHaveLength(0);
  });

  it("refuse l'id_token d'une autre personne", async () => {
    // Deux `sub` différents : deux identités, qu'on ne mélange pas.
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-7' },
        idClaims: { aud: CLIENT_ID, sub: 'oid-autre', preferred_username: 'autre@client.fr' },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    // Deux `sub` : l'`oid` du jeton et les adresses de userinfo ne sont pas la
    // même personne — rien à lier.
    expect((await callback(app, { state })).headers.location).toBe('/signin?error=sso_failed');
    expect(db.data.get('user') || []).toHaveLength(0);
  });

  it('crée le compte sous l identifiant de connexion quand seul son domaine est autorisé', async () => {
    // L'adresse de messagerie est sur une marque, l'identifiant sur le domaine
    // autorisé : la personne appartient bien à l'organisation.
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-8', email: 'jean@marque.com' },
        idClaims: { aud: CLIENT_ID, sub: 'oid-8', preferred_username: 'jean@client.fr' },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    const res = await callback(app, { state });

    expect(res.headers.location).toBe('/');
    expect(await sessionEmail(app, res)).toBe('jean@client.fr');
    expect(db.data.get('user').map((u) => u.emailLower)).toEqual(['jean@client.fr']);
  });

  it('retrouve le compte existant sous l identifiant de connexion, sans en créer un second', async () => {
    // Installation passée par le plugin mappé sur preferred_username : le compte
    // et son historique sont rangés sous l'identifiant, pas sous l'adresse.
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-9', email: 'j.dupont@client.fr' },
        idClaims: { aud: CLIENT_ID, sub: 'oid-9', preferred_username: 'jean.dupont@client.fr' },
      }),
    );
    const { app, db } = buildTestApp({
      seed: { appSettings: settingsSeed(), user: [userDoc('jean.dupont@client.fr')] },
    });

    const { state } = await startFlow(app);
    const res = await callback(app, { state });

    expect(res.headers.location).toBe('/');
    expect(await sessionEmail(app, res)).toBe('jean.dupont@client.fr');
    const users = db.data.get('user');
    expect(users).toHaveLength(1);
    expect(users[0].authProviders).toEqual(['oidc', 'entra']);
  });

  it('refuse dès que l un des comptes de la personne est désactivé', async () => {
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-10', email: 'nouvelle-adresse@client.fr' },
        idClaims: { aud: CLIENT_ID, sub: 'oid-10', preferred_username: 'banni@client.fr' },
      }),
    );
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('banni@client.fr', { disabled: true })],
      },
    });

    const { state } = await startFlow(app);
    const res = await callback(app, { state });

    expect(res.headers.location).toBe('/signin?error=account_disabled');
    // Surtout pas de compte neuf sous l'autre adresse : ce serait contourner
    // la désactivation.
    expect(db.data.get('user')).toHaveLength(1);
  });

  it("écarte un identifiant de connexion qui n'a pas la forme d'une adresse", async () => {
    vi.stubGlobal(
      'fetch',
      mockEntra({
        profile: { sub: 'oid-11' },
        idClaims: {
          aud: CLIENT_ID,
          sub: 'oid-11',
          preferred_username: '+33612345678',
          upn: 'standard@client.fr',
        },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    expect((await callback(app, { state })).headers.location).toBe('/');
    expect(db.data.get('user').map((u) => u.emailLower)).toEqual(['standard@client.fr']);
  });

  it('refuse un profil sans aucun claim exploitable', async () => {
    vi.stubGlobal('fetch', mockEntra({ profile: { sub: 'oid-9', name: 'Anonyme' } }));
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });

    const { state } = await startFlow(app);
    expect((await callback(app, { state })).headers.location).toBe(
      '/signin?error=sso_email_missing',
    );
    expect(db.data.get('user') || []).toHaveLength(0);
  });

  it('refuse de démarrer sans identifiants ou sans annuaire', async () => {
    const off = buildTestApp({
      seed: { appSettings: [{ key: 'auth', entra: { enabled: false } }] },
    });
    expect(
      (await off.app.inject({ method: 'GET', url: '/api/auth/entra/start' })).headers.location,
    ).toBe('/signin?error=sso_disabled');

    // Activé et complet côté identifiants, mais aucun annuaire à interroger.
    const noDiscovery = buildTestApp({
      seed: {
        appSettings: settingsSeed({
          entra: {
            enabled: true,
            clientId: CLIENT_ID,
            clientSecret: CLIENT_SECRET,
            discoveryUrl: '',
          },
        }),
      },
    });
    expect(
      (await noDiscovery.app.inject({ method: 'GET', url: '/api/auth/entra/start' })).headers
        .location,
    ).toBe('/signin?error=sso_disabled');
  });

  it('échoue proprement si la découverte est injoignable', async () => {
    // Pas de repli codé en dur pour Entra : deviner les endpoints enverrait vers
    // le mauvais annuaire.
    vi.stubGlobal('fetch', mockEntra({ discoveryStatus: 503 }));
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    expect((await startFlow(app)).location).toBe('/signin?error=sso_failed');
  });

  it('refuse un state qui ne correspond pas au cookie (login CSRF)', async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    const { state } = await startFlow(app);
    const res = await callback(app, { state, cookieState: 'state-de-lattaquant' });
    expect(res.headers.location).toBe('/signin?error=sso_state_mismatch');
    expect(String(res.headers['set-cookie'])).not.toContain('mybrief_sess=');
  });

  it('interdit le rejeu d un state déjà consommé', async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    const { state } = await startFlow(app);
    expect((await callback(app, { state })).headers.location).toBe('/');
    expect((await callback(app, { state })).headers.location).toBe(
      '/signin?error=sso_state_mismatch',
    );
  });

  it('refuse un state émis pour un AUTRE fournisseur', async () => {
    // Sinon un code obtenu chez Google pourrait être présenté au callback Entra.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const target = String(url);
        if (target.includes('.well-known')) {
          return {
            ok: true,
            json: async () => ({
              authorization_endpoint: 'https://accounts.google.test/auth',
              token_endpoint: 'https://oauth2.google.test/token',
              userinfo_endpoint: 'https://openid.google.test/userinfo',
            }),
          };
        }
        throw new Error(`URL inattendue: ${target}`);
      }),
    );
    const { app } = buildTestApp({
      seed: {
        appSettings: settingsSeed({ google: { enabled: true, clientId: 'g', clientSecret: 's' } }),
      },
    });

    const { state } = await startFlow(app, '/api/auth/google/start');
    expect((await callback(app, { state })).headers.location).toBe(
      '/signin?error=sso_state_mismatch',
    );
  });

  it('applique les mêmes règles de domaine et de compte désactivé que Google', async () => {
    vi.stubGlobal('fetch', mockEntra({ profile: { sub: 'x', email: 'intrus@ailleurs.com' } }));
    const horsDomaine = buildTestApp({ seed: { appSettings: settingsSeed() } });
    const s1 = await startFlow(horsDomaine.app);
    expect((await callback(horsDomaine.app, { state: s1.state })).headers.location).toBe(
      '/signin?error=domain_not_allowed',
    );
    expect(horsDomaine.db.data.get('user') || []).toHaveLength(0);

    vi.unstubAllGlobals();
    resetDiscoveryCache();
    vi.stubGlobal('fetch', mockEntra({ profile: { sub: 'y', email: 'banni@client.fr' } }));
    const banni = buildTestApp({
      seed: { appSettings: settingsSeed(), user: [userDoc('banni@client.fr', { disabled: true })] },
    });
    const s2 = await startFlow(banni.app);
    expect((await callback(banni.app, { state: s2.state })).headers.location).toBe(
      '/signin?error=account_disabled',
    );
  });

  it("n'expose jamais le secret quand l'échange de code échoue", async () => {
    vi.stubGlobal('fetch', mockEntra({ tokenStatus: 400 }));
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    const { state } = await startFlow(app);
    const res = await callback(app, { state });
    expect(res.headers.location).toBe('/signin?error=sso_failed');
    expect(res.payload).not.toContain(CLIENT_SECRET);
  });

  it('GET /api/auth/config annonce entraEnabled', async () => {
    const on = buildTestApp({ seed: { appSettings: settingsSeed() } });
    expect(
      (await on.app.inject({ method: 'GET', url: '/api/auth/config' })).json().entraEnabled,
    ).toBe(true);
    const off = buildTestApp();
    expect(
      (await off.app.inject({ method: 'GET', url: '/api/auth/config' })).json().entraEnabled,
    ).toBe(false);
  });
});

describe('réglages Entra', () => {
  it('ne laisse jamais fuir le clientSecret', () => {
    const pub = toPublicSettings({
      entra: {
        enabled: true,
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
        discoveryUrl: DISCOVERY_URL,
      },
    });
    expect(JSON.stringify(pub)).not.toContain(CLIENT_SECRET);
    expect(pub.entra.hasSecret).toBe(true);
    expect(pub.entra.discoveryUrl).toBe(DISCOVERY_URL);
  });

  it('un fournisseur incomplet n est jamais utilisable', () => {
    const base = {
      enabled: true,
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      discoveryUrl: DISCOVERY_URL,
    };
    expect(isProviderUsable('entra', { entra: base })).toBe(true);
    expect(isProviderUsable('entra', { entra: { ...base, enabled: false } })).toBe(false);
    expect(isProviderUsable('entra', { entra: { ...base, clientSecret: '' } })).toBe(false);
    expect(isProviderUsable('entra', { entra: { ...base, discoveryUrl: '' } })).toBe(false);
  });

  it('amorce Entra depuis les variables du plugin, DÉSACTIVÉ par défaut', async () => {
    // Aucune modification du .env de production n'est demandée : on relit les
    // variables que le plugin Traefik utilise déjà.
    const db = createFakeDb();
    const repo = createSettingsRepo(db);
    await repo.seedFromEnv({
      CLIENT_ID,
      CLIENT_SECRET,
      OIDC_DISCOVERY_URL: DISCOVERY_URL,
      ALLOWED_EMAIL_DOMAINS: 'client.fr',
    });

    const saved = await repo.get();
    expect(saved.entra.clientId).toBe(CLIENT_ID);
    expect(saved.entra.discoveryUrl).toBe(DISCOVERY_URL);
    // Déployer cette version sur une installation encore servie par le plugin
    // ne doit RIEN changer de visible.
    expect(saved.entra.enabled).toBe(false);
    expect(saved.allowedDomains).toEqual(['client.fr']);
  });

  it("déduit l'URL de découverte de PROVIDER_URL et respecte ENTRA_LOGIN_ENABLED", async () => {
    const repo = createSettingsRepo(createFakeDb());
    await repo.seedFromEnv({
      PROVIDER_URL: `https://login.microsoftonline.com/${TENANT}/v2.0`,
      CLIENT_ID,
      CLIENT_SECRET,
      ENTRA_LOGIN_ENABLED: '1',
    });
    const saved = await repo.get();
    expect(saved.entra.discoveryUrl).toBe(DISCOVERY_URL);
    expect(saved.entra.enabled).toBe(true);
  });

  it("n'amorce PAS Entra quand les variables génériques portent du Google", async () => {
    // Sur la stack myalfred, CLIENT_ID/CLIENT_SECRET alimentent le plugin avec
    // des identifiants Google : les prendre pour de l'Entra créerait un
    // fournisseur mensonger.
    const repo = createSettingsRepo(createFakeDb());
    await repo.seedFromEnv({
      CLIENT_ID: 'google-client',
      CLIENT_SECRET: 'google-secret',
      OIDC_DISCOVERY_URL: 'https://accounts.google.com/.well-known/openid-configuration',
    });
    expect((await repo.get()).entra.clientId).toBe('');
  });

  it("la route admin relaie bien le fournisseur Entra jusqu'à la base", async () => {
    // Régression : le schéma acceptait `entra` mais le handler ne transmettait
    // que `google` — l'interface annonçait « Enregistré » sans rien changer.
    const ADMIN = 'patron@client.fr';
    const { app, db } = buildTestApp({
      seed: {
        user: [userDoc(ADMIN, { role: 'admin' })],
        appSettings: settingsSeed({
          entra: {
            enabled: false,
            clientId: CLIENT_ID,
            clientSecret: CLIENT_SECRET,
            discoveryUrl: DISCOVERY_URL,
          },
        }),
      },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/settings/auth',
      headers: { ...identityHeaders(ADMIN), 'content-type': 'application/json' },
      body: JSON.stringify({ entra: { enabled: true } }),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().settings.entra.enabled).toBe(true);
    expect(db.data.get('appSettings')[0].entra.enabled).toBe(true);
    // Ce qui n'était pas envoyé est conservé — surtout le secret.
    expect(db.data.get('appSettings')[0].entra.clientSecret).toBe(CLIENT_SECRET);
    expect(res.payload).not.toContain(CLIENT_SECRET);
  });

  it('amorce un fournisseur manquant sur une installation déjà configurée', async () => {
    // L'ancien amorçage était « tout ou rien » : le document existant faisait
    // sortir immédiatement, et Entra n'aurait jamais pu être amorcé.
    const db = createFakeDb({
      appSettings: [
        {
          key: 'auth',
          google: { enabled: true, clientId: 'g', clientSecret: 's' },
          allowedDomains: ['deja.fr'],
        },
      ],
    });
    const repo = createSettingsRepo(db);
    await repo.seedFromEnv({
      CLIENT_ID,
      CLIENT_SECRET,
      OIDC_DISCOVERY_URL: DISCOVERY_URL,
      ALLOWED_EMAIL_DOMAINS: 'ignore.fr',
    });

    const saved = await repo.get();
    expect(saved.entra.clientId).toBe(CLIENT_ID);
    // Ce qui était déjà saisi n'est jamais écrasé.
    expect(saved.google.clientId).toBe('g');
    expect(saved.allowedDomains).toEqual(['deja.fr']);
  });
});

describe('autorité Entra configurée', () => {
  it('accepte une URL de découverte v2.0 désignant un tenant par son GUID (précise)', () => {
    const precise = { host: 'login.microsoftonline.com', tenant: TENANT, precise: true };
    expect(entraAuthorityOf(DISCOVERY_URL)).toEqual(precise);
    // Casse normalisée : c'est le GUID minuscule que porte `tid`.
    expect(entraAuthorityOf(DISCOVERY_URL.replace(TENANT, TENANT.toUpperCase()))).toEqual(precise);
    // Cloud US Government.
    expect(entraAuthorityOf(DISCOVERY_URL.replace('.com/', '.us/'))).toEqual({
      ...precise,
      host: 'login.microsoftonline.us',
    });
  });

  it.each(['organizations', 'common', 'consumers', 'Organizations'])(
    'accepte l’autorité ouverte %s (non précise)',
    (tenant) => {
      expect(entraAuthorityOf(DISCOVERY_URL.replace(TENANT, tenant))).toEqual({
        host: 'login.microsoftonline.com',
        tenant: tenant.toLowerCase(),
        precise: false,
      });
    },
  );

  it.each([
    [
      'nom de domaine',
      'https://login.microsoftonline.com/contoso.onmicrosoft.com/v2.0/.well-known/openid-configuration',
    ],
    ['segment inconnu', DISCOVERY_URL.replace(TENANT, 'tenant')],
    ['v1', `https://login.microsoftonline.com/${TENANT}/.well-known/openid-configuration`],
    ['v1 ouverte', 'https://login.microsoftonline.com/common/.well-known/openid-configuration'],
    ['autre hôte', `https://login.example.com/${TENANT}/v2.0/.well-known/openid-configuration`],
    ['http', DISCOVERY_URL.replace('https:', 'http:')],
    ['port', DISCOVERY_URL.replace('.com/', '.com:8443/')],
    ['paramètres', `${DISCOVERY_URL}?appid=x`],
    ['paramètres sur organizations', `${DISCOVERY_URL.replace(TENANT, 'organizations')}?x=1`],
    ['Google', 'https://accounts.google.com/.well-known/openid-configuration'],
    ['vide', ''],
  ])('refuse %s', (_label, url) => {
    expect(entraAuthorityOf(url)).toBeNull();
  });

  it('une config enregistrée sur un nom de domaine rend Entra NON configuré, sans planter', async () => {
    const domain = DISCOVERY_URL.replace(TENANT, 'contoso.onmicrosoft.com');
    const conf = { enabled: true, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET };
    expect(isProviderUsable('entra', { entra: { ...conf, discoveryUrl: domain } })).toBe(false);

    const { app } = buildTestApp({
      seed: { appSettings: settingsSeed({ entra: { ...conf, discoveryUrl: domain } }) },
    });
    expect((await app.inject({ method: 'GET', url: '/api/auth/config' })).json().entraEnabled).toBe(
      false,
    );
    expect(
      (await app.inject({ method: 'GET', url: '/api/auth/entra/start' })).headers.location,
    ).toBe('/signin?error=sso_disabled');
  });

  it('une autorité ouverte laisse Entra configuré', () => {
    const conf = { enabled: true, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET };
    const open = DISCOVERY_URL.replace(TENANT, 'organizations');
    expect(isProviderUsable('entra', { entra: { ...conf, discoveryUrl: open } })).toBe(true);
  });
});

describe("contrôle de l'id_token Entra", () => {
  const NOW = Date.UTC(2026, 11, 9, 12);
  const claims = (overrides = {}) => ({
    aud: CLIENT_ID,
    iss: ISSUER,
    tid: TENANT,
    oid: 'AAAAAAAA-0000-0000-0000-000000000001',
    sub: 'sub-1',
    exp: NOW / 1000 + 600,
    ...overrides,
  });
  const check = (c, opts = {}) => entraIdFromClaims(c, DISCOVERY_URL, { now: NOW, ...opts });

  it('rend « tid:oid », adresse attestée, pour un jeton du tenant configuré', () => {
    expect(check(claims())).toEqual({
      entraId: `${TENANT}:aaaaaaaa-0000-0000-0000-000000000001`,
      attested: true,
    });
  });

  it('refuse un jeton absent ou illisible', () => {
    expect(check({})).toBeNull();
    expect(check(undefined)).toBeNull();
  });

  it('refuse un autre tenant, même avec un émetteur cohérent', () => {
    const other = '99999999-8888-7777-6666-555555555555';
    expect(
      check(claims({ tid: other, iss: `https://login.microsoftonline.com/${other}/v2.0` })),
    ).toBeNull();
  });

  it('refuse un émetteur qui ne correspond pas au tenant ni au cloud configurés', () => {
    expect(check(claims({ iss: `https://sts.windows.net/${TENANT}/` }))).toBeNull();
    expect(check(claims({ iss: ISSUER.replace('.com/', '.us/') }))).toBeNull();
    expect(check(claims({ iss: undefined }))).toBeNull();
  });

  it("refuse un jeton expiré, avec une tolérance d'horloge", () => {
    expect(check(claims({ exp: NOW / 1000 - 120 }))).not.toBeNull();
    expect(check(claims({ exp: NOW / 1000 - 3600 }))).toBeNull();
    expect(check(claims({ exp: undefined }))).toBeNull();
  });

  it('refuse un jeton sans oid', () => {
    expect(check(claims({ oid: undefined }))).toBeNull();
    expect(check(claims({ oid: '  ' }))).toBeNull();
  });

  it('refuse un sub différent de celui de userinfo', () => {
    expect(check(claims(), { profile: { sub: 'sub-1' } })).not.toBeNull();
    expect(check(claims(), { profile: { sub: 'quelquun-dautre' } })).toBeNull();
  });

  it('ne valide rien sans autorité acceptée', () => {
    expect(
      entraIdFromClaims(claims(), DISCOVERY_URL.replace(TENANT, 'contoso.onmicrosoft.com'), {
        now: NOW,
      }),
    ).toBeNull();
    expect(entraIdFromClaims(claims(), '', { now: NOW })).toBeNull();
  });

  describe('autorité ouverte (organizations)', () => {
    const OPEN = DISCOVERY_URL.replace(TENANT, 'organizations');
    const OTHER = '99999999-8888-7777-6666-555555555555';
    const fromOther = (overrides = {}) =>
      claims({ tid: OTHER, iss: `https://login.microsoftonline.com/${OTHER}/v2.0`, ...overrides });
    const checkOpen = (c) => entraIdFromClaims(c, OPEN, { now: NOW });

    it("accepte n'importe quel tid, identité « tid:oid » du jeton", () => {
      expect(checkOpen(fromOther())?.entraId).toBe(`${OTHER}:aaaaaaaa-0000-0000-0000-000000000001`);
    });

    it('exige un émetteur égal à celui du tid du jeton, et un tid GUID', () => {
      expect(checkOpen(fromOther({ iss: ISSUER }))).toBeNull();
      expect(
        checkOpen(fromOther({ iss: `https://login.microsoftonline.us/${OTHER}/v2.0` })),
      ).toBeNull();
      expect(
        checkOpen(claims({ tid: 'common', iss: 'https://login.microsoftonline.com/common/v2.0' })),
      ).toBeNull();
      expect(checkOpen(fromOther({ tid: undefined }))).toBeNull();
    });

    it('garde les autres contrôles : exp, oid', () => {
      expect(checkOpen(fromOther({ exp: NOW / 1000 - 3600 }))).toBeNull();
      expect(checkOpen(fromOther({ oid: undefined }))).toBeNull();
    });

    it("n'atteste l'adresse que sur xms_edov vrai", () => {
      expect(checkOpen(fromOther()).attested).toBe(false);
      for (const yes of [true, 1, '1']) {
        expect(checkOpen(fromOther({ xms_edov: yes })).attested).toBe(true);
      }
      for (const no of [false, 0, '0', 'true', null]) {
        expect(checkOpen(fromOther({ xms_edov: no })).attested).toBe(false);
      }
    });
  });

  it('tenant précis : adresse attestée même sans xms_edov', () => {
    expect(check(claims({ xms_edov: false })).attested).toBe(true);
  });
});

describe('identité Entra au callback (tid:oid)', () => {
  beforeEach(() => resetDiscoveryCache());
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDiscoveryCache();
  });

  // Cf. validClaims : l'oid du jeton factice dérive du `sub` de userinfo.
  const ENTRA_ID = `${TENANT}:oid-de-oid-42`;

  async function login(app) {
    const { state } = await startFlow(app);
    return callback(app, { state });
  }

  it("exige l'id_token : sans lui, aucune session", async () => {
    vi.stubGlobal('fetch', mockEntra({ withIdToken: false }));
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    const res = await login(app);
    expect(res.headers.location).toBe('/signin?error=sso_failed');
    expect(String(res.headers['set-cookie'])).not.toContain('mybrief_sess=');
    expect(db.data.get('user') || []).toHaveLength(0);
  });

  it("refuse un jeton d'un autre tenant", async () => {
    const other = '99999999-8888-7777-6666-555555555555';
    vi.stubGlobal(
      'fetch',
      mockEntra({
        idClaims: { tid: other, iss: `https://login.microsoftonline.com/${other}/v2.0` },
      }),
    );
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    expect((await login(app)).headers.location).toBe('/signin?error=sso_failed');
    expect(db.data.get('user') || []).toHaveLength(0);
  });

  it('refuse un jeton expiré', async () => {
    vi.stubGlobal('fetch', mockEntra({ idClaims: { exp: Math.floor(Date.now() / 1000) - 3600 } }));
    const { app } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    expect((await login(app)).headers.location).toBe('/signin?error=sso_failed');
  });

  it('crée le compte AVEC son identité Entra', async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app, db } = buildTestApp({ seed: { appSettings: settingsSeed() } });
    expect((await login(app)).headers.location).toBe('/');
    expect(db.data.get('user')[0]).toMatchObject({
      emailLower: 'nouveau@client.fr',
      entraId: ENTRA_ID,
    });
  });

  it('lie à la première connexion le compte retrouvé par adresse', async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app, db } = buildTestApp({
      seed: { appSettings: settingsSeed(), user: [userDoc('nouveau@client.fr')] },
    });
    const res = await login(app);
    expect(res.headers.location).toBe('/');
    expect(await sessionEmail(app, res)).toBe('nouveau@client.fr');
    expect(db.data.get('user')).toHaveLength(1);
    expect(db.data.get('user')[0].entraId).toBe(ENTRA_ID);
  });

  it('retrouve le compte par son identité, même sous une adresse inconnue', async () => {
    // L'adresse a changé dans l'annuaire (et son domaine n'est pas autorisé) :
    // c'est l'`oid` qui désigne la personne, pas l'adresse.
    vi.stubGlobal('fetch', mockEntra({ profile: { sub: 'oid-42', email: 'nouvelle@marque.com' } }));
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('ancienne@client.fr', { entraId: ENTRA_ID })],
      },
    });
    const res = await login(app);
    expect(res.headers.location).toBe('/');
    expect(await sessionEmail(app, res)).toBe('ancienne@client.fr');
    expect(db.data.get('user')).toHaveLength(1);
  });

  it('refuse un compte déjà lié à une AUTRE identité Entra', async () => {
    // Adresse réattribuée : le nouveau titulaire ne doit pas ouvrir le compte
    // de l'ancien.
    const theirs = `${TENANT}:oid-de-lancien-titulaire`;
    vi.stubGlobal('fetch', mockEntra());
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('nouveau@client.fr', { entraId: theirs })],
      },
    });
    const res = await login(app);
    expect(res.headers.location).toBe('/signin?error=sso_account_conflict');
    expect(String(res.headers['set-cookie'])).not.toContain('mybrief_sess=');
    expect(db.data.get('user')).toHaveLength(1);
    expect(db.data.get('user')[0].entraId).toBe(theirs);
  });

  it('refuse un compte désactivé AVANT de le lier', async () => {
    vi.stubGlobal('fetch', mockEntra());
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('nouveau@client.fr', { disabled: true })],
      },
    });
    expect((await login(app)).headers.location).toBe('/signin?error=account_disabled');
    expect(db.data.get('user')[0].entraId).toBeUndefined();
  });

  it('refuse le compte désactivé retrouvé par son identité', async () => {
    vi.stubGlobal('fetch', mockEntra({ profile: { sub: 'oid-42', email: 'autre@client.fr' } }));
    const { app } = buildTestApp({
      seed: {
        appSettings: settingsSeed(),
        user: [userDoc('nouveau@client.fr', { entraId: ENTRA_ID, disabled: true })],
      },
    });
    expect((await login(app)).headers.location).toBe('/signin?error=account_disabled');
  });

  describe('autorité ouverte (organizations)', () => {
    const OTHER = '99999999-8888-7777-6666-555555555555';
    const OTHER_ID = `${OTHER}:oid-de-oid-42`;
    const fromOther = { tid: OTHER, iss: `https://login.microsoftonline.com/${OTHER}/v2.0` };
    const openSeed = () =>
      settingsSeed({
        entra: {
          enabled: true,
          clientId: CLIENT_ID,
          clientSecret: CLIENT_SECRET,
          discoveryUrl: DISCOVERY_URL.replace(TENANT, 'organizations'),
        },
      });

    it('connecte le compte déjà lié, quel que soit son annuaire et sans xms_edov', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: fromOther }));
      const { app } = buildTestApp({
        seed: {
          appSettings: openSeed(),
          user: [userDoc('prospect@ailleurs.com', { entraId: OTHER_ID })],
        },
      });
      const res = await login(app);
      expect(res.headers.location).toBe('/');
      expect(await sessionEmail(app, res)).toBe('prospect@ailleurs.com');
    });

    it('refuse la première liaison par adresse sans xms_edov', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: fromOther }));
      const { app, db } = buildTestApp({
        seed: { appSettings: openSeed(), user: [userDoc('nouveau@client.fr')] },
      });
      const res = await login(app);
      expect(res.headers.location).toBe('/signin?error=sso_email_unverified');
      expect(String(res.headers['set-cookie'])).not.toContain('mybrief_sess=');
      expect(db.data.get('user')[0].entraId).toBeUndefined();
    });

    it('lie à la première connexion quand xms_edov atteste l’adresse', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: { ...fromOther, xms_edov: 1 } }));
      const { app, db } = buildTestApp({
        seed: { appSettings: openSeed(), user: [userDoc('nouveau@client.fr')] },
      });
      const res = await login(app);
      expect(res.headers.location).toBe('/');
      expect(await sessionEmail(app, res)).toBe('nouveau@client.fr');
      expect(db.data.get('user')[0].entraId).toBe(OTHER_ID);
    });

    it('ne crée aucun compte sans xms_edov, même sur un domaine autorisé', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: fromOther }));
      const { app, db } = buildTestApp({ seed: { appSettings: openSeed() } });
      expect((await login(app)).headers.location).toBe('/signin?error=sso_email_unverified');
      expect(db.data.get('user') || []).toHaveLength(0);
    });

    it('crée le compte, domaine autorisé et adresse attestée', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: { ...fromOther, xms_edov: true } }));
      const { app, db } = buildTestApp({ seed: { appSettings: openSeed() } });
      expect((await login(app)).headers.location).toBe('/');
      expect(db.data.get('user')[0]).toMatchObject({
        emailLower: 'nouveau@client.fr',
        entraId: OTHER_ID,
      });
    });

    it('adresse attestée mais domaine non autorisé : domain_not_allowed, comme avant', async () => {
      vi.stubGlobal(
        'fetch',
        mockEntra({
          profile: { sub: 'oid-42', email: 'prospect@ailleurs.com' },
          idClaims: { ...fromOther, xms_edov: '1' },
        }),
      );
      const { app, db } = buildTestApp({ seed: { appSettings: openSeed() } });
      expect((await login(app)).headers.location).toBe('/signin?error=domain_not_allowed');
      expect(db.data.get('user') || []).toHaveLength(0);
    });

    it('refuse un compte désactivé avant même de juger l’attestation', async () => {
      vi.stubGlobal('fetch', mockEntra({ idClaims: fromOther }));
      const { app } = buildTestApp({
        seed: { appSettings: openSeed(), user: [userDoc('nouveau@client.fr', { disabled: true })] },
      });
      expect((await login(app)).headers.location).toBe('/signin?error=account_disabled');
    });
  });

  it("la liaison est conditionnelle : un compte déjà lié n'est jamais réécrit", async () => {
    const db = createFakeDb({ user: [userDoc('a@client.fr', { entraId: 'x:1' })] });
    const users = createUsersRepo(db);
    expect(await users.linkEntraId('a@client.fr', 'x:2')).toBe(false);
    expect(db.data.get('user')[0].entraId).toBe('x:1');
  });

  it("Google ne lit ni n'écrit d'identité Entra", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const target = String(url);
        if (target.includes('.well-known')) {
          return {
            ok: true,
            json: async () => ({
              authorization_endpoint: 'https://accounts.google.test/auth',
              token_endpoint: 'https://oauth2.google.test/token',
              userinfo_endpoint: 'https://openid.google.test/userinfo',
            }),
          };
        }
        if (target.includes('/token')) {
          return { ok: true, status: 200, json: async () => ({ access_token: 'at-g' }) };
        }
        return {
          ok: true,
          json: async () => ({ sub: 'g-1', email: 'nouveau@client.fr', email_verified: true }),
        };
      }),
    );
    const { app, db } = buildTestApp({
      seed: {
        appSettings: settingsSeed({ google: { enabled: true, clientId: 'g', clientSecret: 's' } }),
      },
    });
    const { state } = await startFlow(app, '/api/auth/google/start');
    const res = await app.inject({
      method: 'GET',
      url: `/api/auth/google/callback?state=${state}&code=c`,
      headers: { cookie: `mybrief_oauth=${state}` },
    });
    expect(res.headers.location).toBe('/');
    expect(db.data.get('user')[0].entraId).toBeUndefined();
  });
});

describe('URL de découverte Entra : administration et amorçage', () => {
  const ADMIN = 'patron@client.fr';
  const post = (app, body) =>
    app.inject({
      method: 'POST',
      url: '/api/admin/settings/auth',
      headers: { ...identityHeaders(ADMIN), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it("l'administration refuse un nom de domaine ou la v1, accepte un GUID ou une autorité ouverte", async () => {
    const { app, db } = buildTestApp({
      seed: { user: [userDoc(ADMIN, { role: 'admin' })], appSettings: settingsSeed() },
    });
    for (const bad of [
      DISCOVERY_URL.replace(TENANT, 'contoso.onmicrosoft.com'),
      DISCOVERY_URL.replace('/v2.0', ''),
      `${DISCOVERY_URL}?x=1`,
    ]) {
      const res = await post(app, { entra: { discoveryUrl: bad } });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('entra_discovery_invalid');
    }
    expect(db.data.get('appSettings')[0].entra.discoveryUrl).toBe(DISCOVERY_URL);

    for (const tenant of [
      '99999999-8888-7777-6666-555555555555',
      'organizations',
      'common',
      'consumers',
    ]) {
      const url = DISCOVERY_URL.replace(TENANT, tenant);
      const ok = await post(app, { entra: { discoveryUrl: url } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().settings.entra.discoveryUrl).toBe(url);
    }
  });

  it("l'amorçage accepte une autorité ouverte", async () => {
    const repo = createSettingsRepo(createFakeDb());
    const open = DISCOVERY_URL.replace(TENANT, 'organizations');
    await repo.seedFromEnv({ CLIENT_ID, CLIENT_SECRET, OIDC_DISCOVERY_URL: open });
    expect((await repo.get()).entra).toMatchObject({ clientId: CLIENT_ID, discoveryUrl: open });
  });

  it("l'amorçage ignore un nom de domaine, en le signalant", async () => {
    const warnings = [];
    const repo = createSettingsRepo(createFakeDb());
    await repo.seedFromEnv(
      {
        CLIENT_ID,
        CLIENT_SECRET,
        OIDC_DISCOVERY_URL: DISCOVERY_URL.replace(TENANT, 'contoso.onmicrosoft.com'),
      },
      { warn: (msg) => warnings.push(msg) },
    );
    expect((await repo.get()).entra.clientId).toBe('');
    expect(warnings.join('\n')).toContain('organizations');
  });
});

describe('secrets clients OAuth scellés au repos', () => {
  const KEY = 'a'.repeat(64);
  const authDoc = (db) => db.data.get('appSettings').find((d) => d.key === 'auth');

  it("scelle les secrets Google et Entra à l'écriture, les rouvre à la lecture", async () => {
    const db = createFakeDb();
    const repo = createSettingsRepo(db, createSecretBox(KEY));
    await repo.update({
      google: { clientId: 'g', clientSecret: 'google-secret' },
      entra: { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, discoveryUrl: DISCOVERY_URL },
    });

    const stored = authDoc(db);
    expect(isSealed(stored.google.clientSecret)).toBe(true);
    expect(isSealed(stored.entra.clientSecret)).toBe(true);
    expect(JSON.stringify(stored)).not.toContain(CLIENT_SECRET);
    expect(JSON.stringify(stored)).not.toContain('google-secret');

    const read = await repo.get();
    expect(read.entra.clientSecret).toBe(CLIENT_SECRET);
    expect(read.google.clientSecret).toBe('google-secret');
    // La vue publique n'en dit que l'existence.
    const pub = toPublicSettings(read);
    expect(pub.entra.hasSecret).toBe(true);
    expect(pub.google.hasSecret).toBe(true);
    expect(JSON.stringify(pub)).not.toContain(CLIENT_SECRET);
  });

  it('lit un secret hérité en clair, et le scelle à la prochaine écriture', async () => {
    const db = createFakeDb({ appSettings: settingsSeed() });
    const repo = createSettingsRepo(db, createSecretBox(KEY));
    expect((await repo.get()).entra.clientSecret).toBe(CLIENT_SECRET);

    await repo.update({ allowedDomains: ['client.fr', 'autre.fr'] });
    expect(isSealed(authDoc(db).entra.clientSecret)).toBe(true);
    expect((await repo.get()).entra.clientSecret).toBe(CLIENT_SECRET);
  });

  it('sans clé, écrit en clair comme avant', async () => {
    const db = createFakeDb();
    const repo = createSettingsRepo(db, createSecretBox(''));
    await repo.update({ entra: { clientSecret: CLIENT_SECRET } });
    expect(authDoc(db).entra.clientSecret).toBe(CLIENT_SECRET);
  });

  it("une enveloppe illisible (clé retirée) n'est pas écrasée par une écriture", async () => {
    const db = createFakeDb();
    await createSettingsRepo(db, createSecretBox(KEY)).update({
      entra: { clientSecret: CLIENT_SECRET },
    });
    const sealed = authDoc(db).entra.clientSecret;

    const keyless = createSettingsRepo(db, createSecretBox(''));
    expect((await keyless.get()).entra.clientSecret).toBe('');
    await keyless.update({ allowedDomains: ['client.fr'] });
    expect(authDoc(db).entra.clientSecret).toEqual(sealed);
  });

  it("l'AAD lie le secret à son fournisseur", async () => {
    const db = createFakeDb();
    const repo = createSettingsRepo(db, createSecretBox(KEY));
    await repo.update({ google: { clientSecret: 'google-secret' } });
    authDoc(db).entra = { ...authDoc(db).entra, clientSecret: authDoc(db).google.clientSecret };
    expect((await repo.get()).entra.clientSecret).toBe('');
  });

  it("câblé dans l'application : le login Entra échange avec le secret descellé", async () => {
    const { app, db } = buildTestApp({
      seed: { appSettings: settingsSeed() },
      config: { connections: { encryptionKey: KEY } },
    });
    await app.settings.update({ allowedDomains: ['client.fr'] });
    expect(isSealed(authDoc(db).entra.clientSecret)).toBe(true);

    const fetchMock = mockEntra();
    vi.stubGlobal('fetch', fetchMock);
    resetDiscoveryCache();
    try {
      const { state } = await startFlow(app);
      expect((await callback(app, { state })).headers.location).toBe('/');
      const tokenCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/token'));
      expect(String(tokenCall[1].body)).toContain(`client_secret=${CLIENT_SECRET}`);
    } finally {
      vi.unstubAllGlobals();
      resetDiscoveryCache();
    }
  });
});
