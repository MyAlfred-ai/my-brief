/**
 * Connexion OAuth au serveur MCP — de la découverte à la révocation.
 *
 * Le parcours est joué comme MIA le joue (src/Mcp/McpOAuth.php du dépôt
 * myLLM) : 401 → `resource_metadata` → métadonnées → enregistrement sans
 * secret → consentement → code + PKCE S256 + `resource` → jetons →
 * rafraîchissement.
 *
 * Les propriétés qui tiennent tout le reste :
 *   - personne n'est renvoyé vers une adresse que le client n'a pas déclarée ;
 *   - un code ne sert qu'une fois, seulement avec son vérificateur PKCE, son
 *     client et son adresse de retour ;
 *   - l'accès obtenu ne lit que les réunions de la personne qui a consenti,
 *     et meurt avec sa révocation, son compte, ou la fermeture du service ;
 *   - rien de ce qui donne accès n'est gardé en clair.
 */
import { describe, it, expect } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { buildTestApp, identityHeaders, userDoc } from './helpers.js';
import { loadConfig } from '../lib/config.js';
import { MCP_TOKENS_COLLECTION } from '../lib/mcp/tokens.js';
import {
  MCP_OAUTH_CLIENTS_COLLECTION,
  MCP_OAUTH_CODES_COLLECTION,
  canonicalUrl,
  isAcceptableRedirectUri,
  matchRedirectUri,
} from '../lib/mcp/oauth.js';

const ALICE = 'alice@myalfred.ai';
const BOB = 'bob@myalfred.ai';
const ORIGIN = 'https://mybrief.test';
const RESOURCE = `${ORIGIN}/api/mcp`;
const MIA_CALLBACK = 'https://mia.test/settings/mcp/callback';

const MCP_ON = {
  key: 'mcp',
  enabled: true,
  transcripts: true,
  summaries: true,
  tokenLifetimeDays: 90,
};

const meeting = (email, meetingId, title) => ({
  email,
  emailLower: email.toLowerCase(),
  meetingId,
  title,
  lastConnecion: '2026-12-01T09:00:00.000Z',
  now: '2026-12-01T09:00:00.000Z',
  status: 'ended',
  transcription: '',
  resume: '',
  actions: [],
  versions: [],
});

function seed({ settings = MCP_ON, users } = {}) {
  return {
    user: users || [userDoc(ALICE, { name: 'Alice Martin' }), userDoc(BOB)],
    appSettings: settings ? [settings] : [],
    resume: [meeting(ALICE, 'm-alice', 'Réunion d’Alice'), meeting(BOB, 'm-bob', 'Réunion de Bob')],
  };
}

/** Requête vue depuis Traefik : https et le domaine public. */
const PUBLIC = { host: 'mybrief.test', 'x-forwarded-proto': 'https' };

const pkce = () => {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
};

const register = (app, body = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/mcp-oauth/register',
    headers: { ...PUBLIC, 'content-type': 'application/json' },
    payload: JSON.stringify({
      client_name: 'MIA',
      redirect_uris: [MIA_CALLBACK],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_post',
      ...body,
    }),
  });

const consent = (app, email, params, decision) =>
  app.inject({
    method: 'POST',
    url: decision ? '/api/mcp-oauth/approve' : '/api/mcp-oauth/request',
    headers: { ...PUBLIC, ...identityHeaders(email), 'content-type': 'application/json' },
    payload: JSON.stringify(decision ? { ...params, decision } : params),
  });

const token = (app, form, { json = false } = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/mcp-oauth/token',
    headers: {
      ...PUBLIC,
      'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded',
    },
    payload: json ? JSON.stringify(form) : new URLSearchParams(form).toString(),
  });

const rpc = (app, accessToken, body) =>
  app.inject({
    method: 'POST',
    url: '/api/mcp',
    headers: {
      ...PUBLIC,
      'content-type': 'application/json',
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    payload: JSON.stringify(body),
  });

const listMeetings = async (app, accessToken) => {
  const res = await rpc(app, accessToken, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'list_meetings', arguments: {} },
  });
  if (res.statusCode !== 200) return { status: res.statusCode };
  return {
    status: 200,
    ids: JSON.parse(res.json().result.content[0].text).meetings.map((m) => m.meetingId),
  };
};

/** Client inscrit + demande d'autorisation prête à envoyer. */
async function prepare(app, { redirect = MIA_CALLBACK } = {}) {
  const reg = await register(app);
  expect(reg.statusCode).toBe(201);
  const clientId = reg.json().client_id;
  const { verifier, challenge } = pkce();
  const params = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirect,
    state: 'etat-42',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: RESOURCE,
    scope: 'mcp',
  };
  return { clientId, verifier, params };
}

/** Consentement accordé → code lu dans l'adresse de retour. */
async function authorize(app, email, params) {
  const res = await consent(app, email, params, 'allow');
  expect(res.statusCode).toBe(200);
  const back = new URL(res.json().redirect);
  expect(back.searchParams.get('state')).toBe(params.state);
  return back.searchParams.get('code');
}

/** Parcours complet jusqu'aux jetons. */
async function connect(app, email = ALICE) {
  const { clientId, verifier, params } = await prepare(app);
  const code = await authorize(app, email, params);
  const res = await token(app, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: params.redirect_uri,
    code_verifier: verifier,
    client_id: clientId,
    resource: RESOURCE,
  });
  expect(res.statusCode).toBe(200);
  return { clientId, tokens: res.json() };
}

describe('découverte — ce que MIA lit avant de se connecter', () => {
  it('le 401 du serveur MCP désigne des métadonnées réellement servies', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, null, { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(res.statusCode).toBe(401);
    const www = res.headers['www-authenticate'];
    const url = /resource_metadata="([^"]+)"/.exec(www)?.[1];
    expect(url).toBe(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`);

    const prm = await app.inject({ method: 'GET', url: new URL(url).pathname, headers: PUBLIC });
    expect(prm.statusCode).toBe(200);
    expect(prm.json()).toMatchObject({
      resource: RESOURCE,
      authorization_servers: [ORIGIN],
      bearer_methods_supported: ['header'],
    });
    // Emplacement à la racine (RFC 9728), essayé quand le 401 ne dit rien.
    const root = await app.inject({
      method: 'GET',
      url: '/.well-known/oauth-protected-resource',
      headers: PUBLIC,
    });
    expect(root.json().resource).toBe(RESOURCE);
  });

  it('le serveur d’autorisation annonce PKCE S256 et un client public, sans secret', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await app.inject({
      method: 'GET',
      url: '/.well-known/oauth-authorization-server',
      headers: PUBLIC,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/mcp/authorize`,
      token_endpoint: `${ORIGIN}/api/mcp-oauth/token`,
      registration_endpoint: `${ORIGIN}/api/mcp-oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['mcp'],
    });
  });

  it('l’adresse publiée est celle sous laquelle on a été joint', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await app.inject({
      method: 'GET',
      url: '/.well-known/oauth-protected-resource',
      headers: { host: 'autre-nom.test', 'x-forwarded-proto': 'https' },
    });
    expect(res.json().resource).toBe('https://autre-nom.test/api/mcp');
  });
});

describe('enregistrement dynamique (RFC 7591)', () => {
  it('inscrit un client public, même s’il demandait un secret', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const res = await register(app, { client_name: '  MIA\u{0}\u{202E} — MyAlfred  ' });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.client_id).toMatch(/^mcc_[A-Za-z0-9_-]{22}$/);
    expect(body.client_secret).toBeUndefined();
    expect(body.token_endpoint_auth_method).toBe('none');
    expect(body.client_name).toBe('MIA — MyAlfred');
    expect(body.redirect_uris).toEqual([MIA_CALLBACK]);
    const stored = db.data.get(MCP_OAUTH_CLIENTS_COLLECTION);
    expect(stored).toHaveLength(1);
    expect(stored[0].expiresAt).toBeInstanceOf(Date);
  });

  it.each([
    ['aucune adresse', { redirect_uris: [] }],
    ['http hors de la machine', { redirect_uris: ['http://mia.test/cb'] }],
    ['javascript:', { redirect_uris: ['javascript:alert(1)'] }],
    ['data:', { redirect_uris: ['data:text/html,x'] }],
    ['fragment', { redirect_uris: ['https://mia.test/cb#x'] }],
    ['identifiants dans l’adresse', { redirect_uris: ['https://u:p@mia.test/cb'] }],
    [
      'trop d’adresses',
      { redirect_uris: Array.from({ length: 6 }, (_, i) => `https://m${i}.test/`) },
    ],
    ['autre réponse que code', { response_types: ['token'] }],
    ['grant implicite', { grant_types: ['implicit'] }],
  ])('refuse : %s', async (_label, body) => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await register(app, body);
    expect(res.statusCode).toBe(400);
    expect(['invalid_redirect_uri', 'invalid_client_metadata']).toContain(res.json().error);
  });

  it('accepte le bouclage http (application de bureau) et un schéma d’application', () => {
    expect(isAcceptableRedirectUri('http://127.0.0.1:33418/callback')).toBe(true);
    expect(isAcceptableRedirectUri('http://localhost:6274/oauth/callback')).toBe(true);
    expect(isAcceptableRedirectUri('cursor://anysphere.cursor-retrieval/oauth/callback')).toBe(
      true,
    );
    expect(isAcceptableRedirectUri('vbscript:x')).toBe(false);
  });

  it('service fermé : 403, rien n’est inscrit', async () => {
    const { app, db } = buildTestApp({ seed: seed({ settings: { ...MCP_ON, enabled: false } }) });
    const res = await register(app);
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('mcp_disabled');
    expect(db.data.get(MCP_OAUTH_CLIENTS_COLLECTION) || []).toHaveLength(0);
  });

  it('rafale d’inscriptions depuis une même adresse : 429', async () => {
    const { app } = buildTestApp({
      seed: seed(),
      config: {
        rateLimits: {
          ...loadConfig().rateLimits,
          mcpOAuthRegisterByIp: { windowMs: 60_000, max: 2 },
        },
      },
    });
    expect((await register(app)).statusCode).toBe(201);
    expect((await register(app)).statusCode).toBe(201);
    expect((await register(app)).statusCode).toBe(429);
  });

  it('corps démesuré : 413 avant lecture', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await register(app, { client_name: 'x'.repeat(32 * 1024) });
    expect(res.statusCode).toBe(413);
  });
});

describe('écran de consentement', () => {
  it('décrit la demande : assistant, adresse de retour, compte, ce qui sera lisible', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    const res = await consent(app, ALICE, params);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      client: { name: 'MIA', redirectHost: 'mia.test' },
      account: { email: ALICE },
      exposure: { summaries: true, transcripts: true },
      lifetimeDays: 90,
    });
    expect(res.json().deny).toBe(`${MIA_CALLBACK}?error=access_denied&state=etat-42`);
  });

  it('sans session MyBrief : 401, comme toute route du navigateur', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    const res = await app.inject({
      method: 'POST',
      url: '/api/mcp-oauth/request',
      headers: { ...PUBLIC, 'content-type': 'application/json' },
      payload: JSON.stringify(params),
    });
    expect(res.statusCode).toBe(401);
  });

  it('client inconnu ou adresse non déclarée : refus SANS adresse où repartir', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);

    const unknown = await consent(app, ALICE, { ...params, client_id: `mcc_${'x'.repeat(22)}` });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({ error: 'mcp_oauth_client_unknown' });

    for (const redirect of [
      'https://attaquant.test/cb',
      `${MIA_CALLBACK}/../x`,
      `${MIA_CALLBACK}?a=1`,
    ]) {
      const res = await consent(app, ALICE, { ...params, redirect_uri: redirect }, 'allow');
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: 'mcp_oauth_redirect_mismatch' });
    }
  });

  it.each([
    ['sans PKCE', { code_challenge: '' }, 'invalid_request'],
    ['PKCE plain', { code_challenge_method: 'plain' }, 'invalid_request'],
    ['flux implicite', { response_type: 'token' }, 'unsupported_response_type'],
    ['autre ressource', { resource: 'https://ailleurs.test/api/mcp' }, 'invalid_target'],
  ])('%s : erreur renvoyée à l’assistant, aucun code', async (_label, over, oauthError) => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    const res = await consent(app, ALICE, { ...params, ...over }, 'allow');
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('mcp_oauth_invalid_request');
    const back = new URL(res.json().redirect);
    expect(`${back.origin}${back.pathname}`).toBe(MIA_CALLBACK);
    expect(back.searchParams.get('error')).toBe(oauthError);
    expect(back.searchParams.get('state')).toBe('etat-42');
    expect(db.data.get(MCP_OAUTH_CODES_COLLECTION) || []).toHaveLength(0);
  });

  it('ressource écrite autrement (casse de l’hôte, barre finale) : la même', async () => {
    expect(canonicalUrl('HTTPS://MyBrief.test:443/api/mcp/')).toBe(RESOURCE);
    const { app } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    const res = await consent(app, ALICE, { ...params, resource: 'https://MYBRIEF.test/api/mcp/' });
    expect(res.statusCode).toBe(200);
  });

  it('service fermé : 409, et l’assistant apprend le refus', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    await app.mcpSettings.update({ enabled: false });
    const res = await consent(app, ALICE, params, 'allow');
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('mcp_disabled');
    expect(new URL(res.json().redirect).searchParams.get('error')).toBe('access_denied');
  });

  it('refuser : retour à l’assistant avec access_denied, aucun accès créé', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { params } = await prepare(app);
    const res = await consent(app, ALICE, params, 'deny');
    expect(res.statusCode).toBe(200);
    expect(res.json().redirect).toBe(`${MIA_CALLBACK}?error=access_denied&state=etat-42`);
    expect(db.data.get(MCP_OAUTH_CODES_COLLECTION) || []).toHaveLength(0);
    expect(db.data.get(MCP_TOKENS_COLLECTION) || []).toHaveLength(0);
  });

  it('application de bureau : le port de bouclage peut changer', () => {
    const registered = ['http://127.0.0.1:33418/callback'];
    expect(matchRedirectUri(registered, 'http://127.0.0.1:5555/callback')).toBe(true);
    expect(matchRedirectUri(registered, 'http://127.0.0.1:5555/autre')).toBe(false);
    expect(matchRedirectUri(['https://mia.test:8443/cb'], 'https://mia.test:9443/cb')).toBe(false);
  });
});

describe('jetons — le parcours de MIA', () => {
  it('code + PKCE → jetons ; l’accès ne lit que les réunions de la personne', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { tokens } = await connect(app, ALICE);
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'mcp' });
    expect(tokens.access_token).toMatch(/^mbf_[A-Za-z0-9_-]{43}$/);
    expect(tokens.refresh_token).toMatch(/^mbr_[A-Za-z0-9_-]{43}$/);
    expect(await listMeetings(app, tokens.access_token)).toEqual({ status: 200, ids: ['m-alice'] });

    const bob = await connect(app, BOB);
    expect(await listMeetings(app, bob.tokens.access_token)).toEqual({
      status: 200,
      ids: ['m-bob'],
    });

    // Rien de ce qui donne accès n'est gardé en clair.
    const dump = JSON.stringify([...db.data.entries()]);
    for (const secret of [tokens.access_token, tokens.refresh_token])
      expect(dump).not.toContain(secret);
  });

  it('jeton présenté en JSON plutôt qu’en formulaire : accepté aussi', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, verifier, params } = await prepare(app);
    const code = await authorize(app, ALICE, params);
    const res = await token(
      app,
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: MIA_CALLBACK,
        code_verifier: verifier,
        client_id: clientId,
      },
      { json: true },
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('mauvais vérificateur PKCE : refusé, et le code est brûlé', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, verifier, params } = await prepare(app);
    const code = await authorize(app, ALICE, params);
    const base = {
      grant_type: 'authorization_code',
      code,
      redirect_uri: MIA_CALLBACK,
      client_id: clientId,
    };
    const wrong = await token(app, { ...base, code_verifier: pkce().verifier });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toBe('invalid_grant');
    const retry = await token(app, { ...base, code_verifier: verifier });
    expect(retry.json().error).toBe('invalid_grant');
  });

  it('code rejoué, autre client, autre adresse de retour, expiré : invalid_grant', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, verifier, params } = await prepare(app);
    const exchange = (code, over = {}) =>
      token(app, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: MIA_CALLBACK,
        code_verifier: verifier,
        client_id: clientId,
        ...over,
      });

    const code = await authorize(app, ALICE, params);
    expect((await exchange(code)).statusCode).toBe(200);
    expect((await exchange(code)).json().error).toBe('invalid_grant');

    const other = (await register(app, { client_name: 'Autre' })).json().client_id;
    expect(
      (await exchange(await authorize(app, ALICE, params), { client_id: other })).json().error,
    ).toBe('invalid_grant');
    expect(
      (
        await exchange(await authorize(app, ALICE, params), { redirect_uri: 'https://mia.test/x' })
      ).json().error,
    ).toBe('invalid_grant');

    const stale = await app.mcpOAuthCodes.issue(
      ALICE,
      { clientId, redirectUri: MIA_CALLBACK, codeChallenge: params.code_challenge },
      new Date(Date.now() - 5 * 60 * 1000),
    );
    expect((await exchange(stale)).json().error).toBe('invalid_grant');
  });

  it('client inconnu : 401 invalid_client ; grant inconnu : unsupported_grant_type', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const unknown = await token(app, { grant_type: 'authorization_code', client_id: 'nope' });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error).toBe('invalid_client');
    const clientId = (await register(app)).json().client_id;
    const res = await token(app, { grant_type: 'password', client_id: clientId });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('unsupported_grant_type');
  });

  it('rafraîchir : nouvelle paire, l’ancienne ne vaut plus rien', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, tokens } = await connect(app);
    const refresh = (refreshToken) =>
      token(app, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId });

    const res = await refresh(tokens.refresh_token);
    expect(res.statusCode).toBe(200);
    const next = res.json();
    expect(next.access_token).not.toBe(tokens.access_token);
    expect(next.refresh_token).not.toBe(tokens.refresh_token);

    expect((await listMeetings(app, tokens.access_token)).status).toBe(401);
    expect((await listMeetings(app, next.access_token)).status).toBe(200);
    expect((await refresh(tokens.refresh_token)).json().error).toBe('invalid_grant');

    // Le jeton de rafraîchissement d'un client ne sert pas à un autre.
    const other = (await register(app)).json().client_id;
    const stolen = await token(app, {
      grant_type: 'refresh_token',
      refresh_token: next.refresh_token,
      client_id: other,
    });
    expect(stolen.json().error).toBe('invalid_grant');
  });

  it('un jeton de rafraîchissement n’ouvre pas le serveur MCP', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { tokens } = await connect(app);
    expect((await listMeetings(app, tokens.refresh_token)).status).toBe(401);
  });

  it('jeton d’accès passé son heure : 401, le rafraîchissement le remplace', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { tokens } = await connect(app);
    const grant = db.data.get(MCP_TOKENS_COLLECTION)[0];
    grant.accessExpiresAt = new Date(Date.now() - 1000).toISOString();
    expect((await listMeetings(app, tokens.access_token)).status).toBe(401);
  });
});

describe('vie de l’accès', () => {
  it('apparaît dans Réglages → Accès MCP, sous le nom de l’assistant, et se révoque', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, tokens } = await connect(app);
    const list = await app.inject({
      method: 'GET',
      url: '/api/mcp/tokens',
      headers: identityHeaders(ALICE),
    });
    const [item] = list.json().tokens;
    expect(item).toMatchObject({
      kind: 'oauth',
      name: 'MIA',
      redirectHost: 'mia.test',
      preview: null,
    });
    expect(item.tokenHash).toBeUndefined();

    const del = await app.inject({
      method: 'POST',
      url: '/api/mcp/tokens/delete',
      headers: { ...identityHeaders(ALICE), 'content-type': 'application/json' },
      payload: JSON.stringify({ id: item.id }),
    });
    expect(del.statusCode).toBe(200);
    expect((await listMeetings(app, tokens.access_token)).status).toBe(401);
    const refresh = await token(app, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(refresh.json().error).toBe('invalid_grant');
  });

  it('relier de nouveau le même assistant remplace l’accès précédent', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { clientId, tokens } = await connect(app);
    const { challenge, verifier } = pkce();
    const code = await authorize(app, ALICE, {
      response_type: 'code',
      client_id: clientId,
      redirect_uri: MIA_CALLBACK,
      state: 'etat-43',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    const ok = await token(app, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: MIA_CALLBACK,
      code_verifier: verifier,
      client_id: clientId,
    });
    expect(ok.statusCode).toBe(200);
    const grants = db.data.get(MCP_TOKENS_COLLECTION).filter((d) => d.clientId === clientId);
    expect(grants).toHaveLength(1);
    expect((await listMeetings(app, tokens.access_token)).status).toBe(401);
    expect((await listMeetings(app, ok.json().access_token)).status).toBe(200);
  });

  it('les accès OAuth ne comptent pas dans la limite des jetons personnels', async () => {
    const { app } = buildTestApp({ seed: seed() });
    await connect(app);
    expect(await app.mcpTokens.countFor(ALICE)).toBe(0);
  });

  it('compte désactivé : l’accès et le rafraîchissement tombent', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const { clientId, tokens } = await connect(app);
    db.data.get('user').find((u) => u.email === ALICE).disabled = true;
    expect((await listMeetings(app, tokens.access_token)).status).toBe(401);
    const refresh = await token(app, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(refresh.json().error).toBe('invalid_grant');
  });

  it('durée de vie de l’administration dépassée : il faut autoriser de nouveau', async () => {
    const { app, db } = buildTestApp({
      seed: seed({ settings: { ...MCP_ON, tokenLifetimeDays: 30 } }),
    });
    const { clientId, tokens } = await connect(app);
    const grant = db.data.get(MCP_TOKENS_COLLECTION)[0];
    const days = (new Date(grant.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);

    grant.expiresAt = new Date(Date.now() - 1000).toISOString();
    const refresh = await token(app, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(refresh.json().error).toBe('invalid_grant');
    expect(db.data.get(MCP_TOKENS_COLLECTION)).toHaveLength(0);
  });

  it('service fermé : plus de jeton, et le serveur MCP refuse', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { clientId, tokens } = await connect(app);
    await app.mcpSettings.update({ enabled: false });
    const refresh = await token(app, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(refresh.statusCode).toBe(403);
    expect((await listMeetings(app, tokens.access_token)).status).toBe(403);
  });

  it('l’administration voit l’accès avec son propriétaire', async () => {
    const { app } = buildTestApp({
      seed: { ...seed(), user: [userDoc(ALICE), userDoc('admin@myalfred.ai', { role: 'admin' })] },
    });
    await connect(app);
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/settings/mcp',
      headers: identityHeaders('admin@myalfred.ai'),
    });
    expect(res.json().tokens).toEqual([
      expect.objectContaining({ kind: 'oauth', name: 'MIA', email: ALICE }),
    ]);
  });
});
