/**
 * Serveur MCP — jetons personnels, protocole, outils, administration.
 *
 * Les propriétés qui tiennent tout le reste :
 *   - un jeton ne lit QUE les réunions et les tags de son auteur ;
 *   - rien n'est lu sans jeton valide, ni quand l'administration a fermé le
 *     service, ni pour un compte désactivé ;
 *   - ce que l'administration n'expose pas (transcriptions, comptes rendus)
 *     n'est ni listé ni lisible ni cherchable ;
 *   - le jeton n'existe en clair qu'une fois, dans la réponse de création.
 */
import { describe, it, expect } from 'vitest';
import { buildTestApp, identityHeaders, userDoc } from './helpers.js';
import { hashMcpToken, MCP_TOKENS_COLLECTION, MCP_TOKENS_PER_USER } from '../lib/mcp/tokens.js';
import { OWNED_COLLECTIONS } from '../lib/ownerScope.js';
import { MCP_PROTOCOL_LATEST } from '../lib/mcp/protocol.js';
import { loadConfig } from '../lib/config.js';

const ALICE = 'alice@myalfred.ai';
const BOB = 'bob@myalfred.ai';
const ADMIN = 'admin@myalfred.ai';

const TOKEN_A = `mbf_${'A'.repeat(43)}`;
const TOKEN_B = `mbf_${'B'.repeat(43)}`;

const tokenDoc = (email, token, over = {}) => ({
  id: `id-${token.slice(4, 8)}-${email.split('@')[0]}`,
  email,
  emailLower: email.toLowerCase(),
  name: 'MIA',
  tokenHash: hashMcpToken(token),
  preview: `${token.slice(0, 8)}…${token.slice(-4)}`,
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: null,
  lastUsedAt: null,
  lastClient: null,
  ...over,
});

const tag = (email, id, label, context = '') => ({
  email,
  emailLower: email.toLowerCase(),
  id,
  label,
  labelLower: label.toLowerCase(),
  color: 'blue',
  context,
});

const meeting = (email, meetingId, over = {}) => ({
  email,
  emailLower: email.toLowerCase(),
  meetingId,
  title: `Réunion ${meetingId}`,
  lastConnecion: '2026-12-01T09:00:00.000Z',
  now: '2026-12-01T09:00:00.000Z',
  meetingDuration: 1800,
  status: 'ended',
  transcription: '',
  transcriptionChars: 0,
  resume: '',
  notes: '',
  actions: [],
  versions: [],
  ...over,
});

const MCP_ON = {
  key: 'mcp',
  enabled: true,
  transcripts: true,
  summaries: true,
  tokenLifetimeDays: 90,
};

function seed({ settings = MCP_ON, tokens, users, extra = {} } = {}) {
  return {
    user: users || [
      userDoc(ALICE, { name: 'Alice Martin' }),
      userDoc(BOB),
      userDoc(ADMIN, { role: 'admin' }),
    ],
    appSettings: settings ? [settings] : [],
    [MCP_TOKENS_COLLECTION]: tokens || [tokenDoc(ALICE, TOKEN_A), tokenDoc(BOB, TOKEN_B)],
    userTags: [
      tag(ALICE, 'tag-budget', 'Projet Étoile', 'Refonte du site du client Étoile.'),
      tag(ALICE, 'tag-rh', 'RH'),
      tag(BOB, 'tag-bob', 'Projet Étoile'),
    ],
    resume: [
      meeting(ALICE, 'm-1', {
        title: 'Lancement Étoile',
        tagId: 'tag-budget',
        lastConnecion: '2026-11-03T09:00:00.000Z',
        transcription:
          'Alice : bonjour à tous\nBruno : le budget prévu est de 40 000 euros\nAlice : on valide le budget',
        transcriptionChars: 96,
        resume:
          '<h2>Décisions</h2><ul><li>Budget validé : <strong>40 000 €</strong></li></ul><p>Suite en janvier.</p>',
        notes: 'Penser au devis',
        actions: [
          { title: 'Envoyer le devis', owner: 'Bruno', dueDate: '2026-11-10', show: true },
          { title: 'Nouvelle action', owner: 'À définir' },
          { title: 'Action masquée', show: false },
        ],
        versions: [
          { id: 'v1', html: '<p>x</p>', template: 'cr', generatedAt: '2026-11-03T10:00:00Z' },
        ],
      }),
      meeting(ALICE, 'm-2', {
        title: 'Point RH',
        tagId: 'tag-rh',
        lastConnecion: '2026-12-10T09:00:00.000Z',
        transcription: 'Carla : entretien annuel de Denis',
        resume: '<p>Rien sur les finances.</p>',
      }),
      meeting(ALICE, 'm-3', { title: 'Sans tag', lastConnecion: '2026-10-01T09:00:00.000Z' }),
      meeting(BOB, 'm-bob', {
        title: 'Budget secret de Bob',
        tagId: 'tag-bob',
        transcription: 'Bob : le budget secret est de 1 million',
        resume: '<p>budget secret</p>',
      }),
    ],
    ...extra,
  };
}

const rpc = (app, body, { token = TOKEN_A, headers = {} } = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/mcp',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    payload: JSON.stringify(body),
  });

let nextId = 1;
const call = (name, args = {}) => ({
  jsonrpc: '2.0',
  id: nextId++,
  method: 'tools/call',
  params: { name, arguments: args },
});

/** Le résultat d'un outil, décodé du texte JSON. */
async function tool(app, name, args, options) {
  const res = await rpc(app, call(name, args), options);
  expect(res.statusCode).toBe(200);
  const { result, error } = res.json();
  expect(error).toBeUndefined();
  return { result, data: result.isError ? null : JSON.parse(result.content[0].text) };
}

describe('POST /api/mcp — accès', () => {
  it('sans jeton : 401 avec WWW-Authenticate, avant toute lecture du corps', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await app.inject({
      method: 'POST',
      url: '/api/mcp',
      headers: { 'content-type': 'application/json' },
      payload: '{ pas du json',
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('unauthenticated');
    expect(res.headers['www-authenticate']).toMatch(/^Bearer /);
  });

  it('jeton inconnu, mal formé ou expiré : 401', async () => {
    const expired = `mbf_${'C'.repeat(43)}`;
    const { app } = buildTestApp({
      seed: seed({
        tokens: [tokenDoc(ALICE, expired, { expiresAt: '2026-01-01T00:00:00.000Z' })],
      }),
    });
    for (const token of [TOKEN_A, 'mbf_court', expired]) {
      const res = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token });
      expect([token, res.statusCode]).toEqual([token, 401]);
    }
  });

  it('compte désactivé ou supprimé : le jeton ne sert plus', async () => {
    const { app } = buildTestApp({
      seed: seed({ users: [userDoc(ALICE, { disabled: true })] }),
    });
    for (const token of [TOKEN_A, TOKEN_B]) {
      const res = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token });
      expect(res.statusCode).toBe(401);
    }
  });

  it('service fermé par l’administration : 403 mcp_disabled, même avec un jeton valide', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: null }) });
    const res = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('mcp_disabled');
  });

  it('appel d’une autre origine de navigateur : 403', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(
      app,
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { headers: { origin: 'https://attaquant.example', host: 'mybrief.example' } },
    );
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('origin_forbidden');
  });

  it('GET et DELETE : 405 (ni flux SSE, ni session)', async () => {
    const { app } = buildTestApp({ seed: seed() });
    for (const method of ['GET', 'DELETE']) {
      const res = await app.inject({
        method,
        url: '/api/mcp',
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      expect([method, res.statusCode]).toEqual([method, 405]);
    }
  });

  it('version de protocole inconnue en en-tête : 400', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(
      app,
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { headers: { 'mcp-protocol-version': '1999-01-01' } },
    );
    expect(res.statusCode).toBe(400);
  });

  it('trop d’appels pour un même jeton : 429', async () => {
    const { app } = buildTestApp({
      seed: seed(),
      config: {
        rateLimits: {
          ...loadConfig().rateLimits,
          mcpCallsByToken: { windowMs: 60_000, max: 2 },
        },
      },
    });
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    expect((await rpc(app, ping)).statusCode).toBe(200);
    expect((await rpc(app, ping)).statusCode).toBe(200);
    expect((await rpc(app, ping)).statusCode).toBe(429);
    // L'autre jeton a son propre compteur.
    expect((await rpc(app, ping, { token: TOKEN_B })).statusCode).toBe(200);
  });
});

describe('POST /api/mcp — protocole', () => {
  it('initialize : version négociée, outils annoncés, consignes qui nomment la personne', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const res = await rpc(app, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'MIA', version: '1.4' },
      },
    });
    expect(res.statusCode).toBe(200);
    const { result } = res.json();
    expect(result.protocolVersion).toBe('2025-06-18');
    expect(result.capabilities.tools).toBeDefined();
    expect(result.serverInfo.name).toBe('mybrief');
    expect(result.instructions).toContain(ALICE);
    expect(result.instructions).toContain('Alice Martin');
    // L'usage est noté sur le jeton : date et client annoncé.
    const stored = db.data.get(MCP_TOKENS_COLLECTION).find((t) => t.email === ALICE);
    expect(stored.lastClient).toBe('MIA 1.4');
    expect(stored.lastUsedAt).toBeTruthy();
  });

  it('initialize : version inconnue → la plus récente comprise', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2099-01-01' },
    });
    expect(res.json().result.protocolVersion).toBe(MCP_PROTOCOL_LATEST);
  });

  it('notification : 202 sans corps', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, { jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
  });

  it('méthode inconnue : -32601 ; message invalide : -32600', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const unknown = await rpc(app, { jsonrpc: '2.0', id: 7, method: 'sampling/createMessage' });
    expect(unknown.json()).toMatchObject({ id: 7, error: { code: -32601 } });
    const invalid = await rpc(app, { id: 8, method: 'ping' });
    expect(invalid.json()).toMatchObject({ error: { code: -32600 } });
  });

  it('lot JSON-RPC : une réponse par requête, rien pour la notification', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, [
      { jsonrpc: '2.0', id: 'a', method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 'b', method: 'tools/list' },
    ]);
    const body = res.json();
    expect(body.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('tools/list : cinq outils, tous en lecture seule', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const { tools } = res.json().result;
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_meeting',
      'get_transcript',
      'list_meetings',
      'list_tags',
      'search_meetings',
    ]);
    for (const t of tools) {
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(t.inputSchema.type).toBe('object');
    }
  });

  it('outil inconnu : erreur -32602', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await rpc(app, call('delete_meeting', { meetingId: 'm-1' }));
    expect(res.json().error.code).toBe(-32602);
  });
});

describe('outils MCP — ce que lit un jeton', () => {
  it('list_tags : les tags de l’auteur seul, avec leur contexte et leur nombre de réunions', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { data } = await tool(app, 'list_tags');
    expect(data.tags).toEqual([
      {
        id: 'tag-budget',
        label: 'Projet Étoile',
        context: 'Refonte du site du client Étoile.',
        meetingCount: 1,
      },
      { id: 'tag-rh', label: 'RH', context: '', meetingCount: 1 },
    ]);
    expect(data.untaggedMeetings).toBe(1);
  });

  it('list_meetings : les réunions de l’auteur, les plus récentes d’abord', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { data } = await tool(app, 'list_meetings');
    expect(data.total).toBe(3);
    expect(data.meetings.map((m) => m.meetingId)).toEqual(['m-2', 'm-1', 'm-3']);
    expect(data.meetings[1]).toMatchObject({
      title: 'Lancement Étoile',
      date: '2026-11-03T09:00:00.000Z',
      durationMinutes: 30,
      tag: { id: 'tag-budget', label: 'Projet Étoile' },
      summaries: 1,
    });
  });

  it('list_meetings : tag par nom (accents ignorés), période, titre, pagination', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const byTag = await tool(app, 'list_meetings', { tag: 'projet etoile' });
    expect(byTag.data.meetings.map((m) => m.meetingId)).toEqual(['m-1']);

    const byPeriod = await tool(app, 'list_meetings', { from: '2026-11-01', to: '2026-11-30' });
    expect(byPeriod.data.meetings.map((m) => m.meetingId)).toEqual(['m-1']);

    const lastDay = await tool(app, 'list_meetings', { from: '2026-12-10', to: '2026-12-10' });
    expect(lastDay.data.meetings.map((m) => m.meetingId)).toEqual(['m-2']);

    const byTitle = await tool(app, 'list_meetings', { titleContains: 'etoile' });
    expect(byTitle.data.meetings.map((m) => m.meetingId)).toEqual(['m-1']);

    const page = await tool(app, 'list_meetings', { limit: 2, offset: 1 });
    expect(page.data).toMatchObject({ total: 3, offset: 1, nextOffset: null });
    expect(page.data.meetings.map((m) => m.meetingId)).toEqual(['m-1', 'm-3']);
  });

  it('list_meetings : tag inconnu ou date illisible → résultat en erreur qui dit quoi corriger', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const unknownTag = await tool(app, 'list_meetings', { tag: 'Inexistant' });
    expect(unknownTag.result.isError).toBe(true);
    expect(unknownTag.result.content[0].text).toContain('Projet Étoile');
    const badDate = await tool(app, 'list_meetings', { from: 'hier' });
    expect(badDate.result.isError).toBe(true);
  });

  it('search_meetings : extraits de la transcription et du compte rendu, jamais chez un autre', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { data } = await tool(app, 'search_meetings', { query: 'budget' });
    expect(data.results.map((r) => r.meetingId)).toEqual(['m-1']);
    const sources = data.results[0].matches.map((m) => m.source);
    expect(sources).toEqual(['transcript', 'transcript', 'summary']);
    expect(data.results[0].matches[0].excerpt).toContain('40 000 euros');
    // La réunion de Bob parle aussi de budget : invisible.
    expect(JSON.stringify(data)).not.toContain('secret');
  });

  it('search_meetings : `in`, tag et accents', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const summaryOnly = await tool(app, 'search_meetings', { query: 'finances', in: 'summary' });
    expect(summaryOnly.data.results.map((r) => r.meetingId)).toEqual(['m-2']);
    const notInTranscript = await tool(app, 'search_meetings', {
      query: 'finances',
      in: 'transcript',
    });
    expect(notInTranscript.data.results).toEqual([]);
    const byTag = await tool(app, 'search_meetings', { query: 'entretien', tag: 'Projet Étoile' });
    expect(byTag.data.results).toEqual([]);
    const accents = await tool(app, 'search_meetings', { query: 'decisions' });
    expect(accents.data.results.map((r) => r.meetingId)).toEqual(['m-1']);
    const tooShort = await tool(app, 'search_meetings', { query: 'a' });
    expect(tooShort.result.isError).toBe(true);
  });

  it('get_meeting : compte rendu en Markdown, notes, actions utiles, contexte du tag', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { data } = await tool(app, 'get_meeting', { meetingId: 'm-1' });
    expect(data.title).toBe('Lancement Étoile');
    expect(data.tag).toEqual({
      id: 'tag-budget',
      label: 'Projet Étoile',
      context: 'Refonte du site du client Étoile.',
    });
    expect(data.summary).toContain('Décisions');
    expect(data.summary).toContain('- Budget validé : **40 000 €**');
    expect(data.summary).not.toContain('<');
    expect(data.notes).toBe('Penser au devis');
    expect(data.actions).toEqual([
      { title: 'Envoyer le devis', description: '', owner: 'Bruno', dueDate: '2026-11-10' },
    ]);
    expect(data.transcript).toEqual({ chars: 96, read: 'get_transcript' });
    expect(data.summaryVersions).toEqual([
      { id: 'v1', template: 'cr', generatedAt: '2026-11-03T10:00:00Z' },
    ]);
  });

  it('get_meeting : la réunion d’un autre n’existe pas', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const { result } = await tool(app, 'get_meeting', { meetingId: 'm-bob' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).not.toContain('secret');
  });

  it('un objet à la place d’un identifiant ne devient pas un opérateur Mongo', async () => {
    const { app } = buildTestApp({ seed: seed() });
    for (const name of ['get_meeting', 'get_transcript']) {
      const { result } = await tool(app, name, { meetingId: { $ne: '' } });
      expect([name, result.isError]).toEqual([name, true]);
    }
  });

  it('get_transcript : par morceaux coupés en fin de ligne, nextOffset jusqu’à la fin', async () => {
    const long = Array.from({ length: 60 }, (_, i) => `Orateur ${i} : ${'x'.repeat(40)}`).join(
      '\n',
    );
    const { app: app } = buildTestApp({
      seed: {
        ...seed(),
        resume: [meeting(ALICE, 'm-long', { transcription: long })],
      },
    });
    const first = await tool(app, 'get_transcript', { meetingId: 'm-long', maxChars: 1000 });
    expect(first.data.totalChars).toBe(long.length);
    expect(first.data.text.endsWith('\n')).toBe(true);
    expect(first.data.text.length).toBeLessThanOrEqual(1000);
    let text = first.data.text;
    let next = first.data.nextOffset;
    while (next !== null) {
      const part = await tool(app, 'get_transcript', {
        meetingId: 'm-long',
        offset: next,
        maxChars: 1000,
      });
      text += part.data.text;
      next = part.data.nextOffset;
    }
    expect(text).toBe(long);
  });
});

describe('outils MCP — ce que l’administration n’expose pas', () => {
  it('sans transcriptions : get_transcript disparaît, la recherche ne les lit plus', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: { ...MCP_ON, transcripts: false } }) });
    const list = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(list.json().result.tools.map((t) => t.name)).not.toContain('get_transcript');
    const direct = await rpc(app, call('get_transcript', { meetingId: 'm-1' }));
    expect(direct.json().error.code).toBe(-32602);
    const search = await tool(app, 'search_meetings', { query: 'bonjour' });
    expect(search.data.results).toEqual([]);
    const meetingData = await tool(app, 'get_meeting', { meetingId: 'm-1' });
    expect(meetingData.data.transcript).toBeUndefined();
  });

  it('sans comptes rendus : ni compte rendu, ni notes, ni actions', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: { ...MCP_ON, summaries: false } }) });
    const { data } = await tool(app, 'get_meeting', { meetingId: 'm-1' });
    expect(data.summary).toBeNull();
    expect(data.notes).toBeUndefined();
    expect(data.actions).toBeUndefined();
    const search = await tool(app, 'search_meetings', { query: 'finances' });
    expect(search.data.results).toEqual([]);
  });
});

describe('Réglages → Accès MCP (routes du navigateur)', () => {
  const post = (app, url, body, email = ALICE) =>
    app.inject({
      method: 'POST',
      url,
      headers: { ...identityHeaders(email), 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });

  it('création : le jeton en clair une seule fois, l’empreinte seule en base, et il marche', async () => {
    const { app, db } = buildTestApp({ seed: seed({ tokens: [] }) });
    const res = await post(app, '/api/mcp/tokens/create', { name: '  MIA  du bureau ' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.token).toMatch(/^mbf_[A-Za-z0-9_-]{43}$/);
    expect(body.item.name).toBe('MIA du bureau');
    expect(body.item.expiresAt).toBeTruthy();
    const stored = db.data.get(MCP_TOKENS_COLLECTION)[0];
    expect(stored.tokenHash).toBe(hashMcpToken(body.token));
    expect(JSON.stringify(stored)).not.toContain(body.token);

    const list = await app.inject({
      method: 'GET',
      url: '/api/mcp/tokens',
      headers: identityHeaders(ALICE),
    });
    expect(JSON.stringify(list.json())).not.toContain(body.token);
    expect(JSON.stringify(list.json())).not.toContain('tokenHash');

    const ping = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: body.token });
    expect(ping.statusCode).toBe(200);
  });

  it('durée de vie fixée par l’administration ; 0 = sans expiration', async () => {
    const { app } = buildTestApp({
      seed: seed({ tokens: [], settings: { ...MCP_ON, tokenLifetimeDays: 0 } }),
    });
    const res = await post(app, '/api/mcp/tokens/create', {});
    expect(res.json().item.expiresAt).toBeNull();
    expect(res.json().item.name).toBe('Jeton MCP');
  });

  it('service fermé : liste lisible, création refusée en 409 (jamais 401/403)', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: null }) });
    const list = await app.inject({
      method: 'GET',
      url: '/api/mcp/tokens',
      headers: identityHeaders(ALICE),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().enabled).toBe(false);
    expect(list.json().tokens).toHaveLength(1);
    const res = await post(app, '/api/mcp/tokens/create', { name: 'x' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('mcp_disabled');
  });

  it(`plafond de ${MCP_TOKENS_PER_USER} jetons par compte`, async () => {
    const tokens = Array.from({ length: MCP_TOKENS_PER_USER }, (_, i) =>
      tokenDoc(ALICE, `mbf_${String(i).padStart(43, 'Z')}`, { id: `t-${i}` }),
    );
    const { app } = buildTestApp({ seed: seed({ tokens }) });
    const res = await post(app, '/api/mcp/tokens/create', { name: 'un de trop' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('mcp_tokens_limit');
  });

  it('révocation : le sien oui, celui d’un autre non (404)', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const others = await post(app, '/api/mcp/tokens/delete', { id: tokenDoc(BOB, TOKEN_B).id });
    expect(others.statusCode).toBe(404);
    const mine = await post(app, '/api/mcp/tokens/delete', { id: tokenDoc(ALICE, TOKEN_A).id });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().tokens).toEqual([]);
    const ping = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(ping.statusCode).toBe(401);
  });

  it('sans session : 401', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await app.inject({ method: 'GET', url: '/api/mcp/tokens' });
    expect(res.statusCode).toBe(401);
  });

  it('les jetons partent avec le compte (OWNED_COLLECTIONS)', () => {
    expect(OWNED_COLLECTIONS).toContain(MCP_TOKENS_COLLECTION);
  });
});

describe('Administration → Serveur MCP', () => {
  const post = (app, url, body, email = ADMIN) =>
    app.inject({
      method: 'POST',
      url,
      headers: { ...identityHeaders(email), 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });

  it('réservé aux administrateurs', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/settings/mcp',
      headers: identityHeaders(ALICE),
    });
    expect(res.statusCode).toBe(403);
  });

  it('fermé à la naissance ; tous les jetons listés avec leur auteur, sans empreinte', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: null }) });
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/settings/mcp',
      headers: identityHeaders(ADMIN),
    });
    const body = res.json();
    expect(body.settings).toMatchObject({
      enabled: false,
      transcripts: true,
      summaries: true,
      tokenLifetimeDays: 90,
    });
    expect(body.tokens.map((t) => t.email).sort()).toEqual([ALICE, BOB]);
    expect(JSON.stringify(body)).not.toContain('tokenHash');
  });

  it('ouvrir, retirer les transcriptions : la liste des outils suit', async () => {
    const { app } = buildTestApp({ seed: seed({ settings: null }) });
    const res = await post(app, '/api/admin/settings/mcp', {
      enabled: true,
      transcripts: false,
      tokenLifetimeDays: 365,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().settings).toMatchObject({
      enabled: true,
      transcripts: false,
      tokenLifetimeDays: 365,
      updatedBy: ADMIN,
    });
    expect(res.json().tools.map((t) => t.name)).not.toContain('get_transcript');
    const ping = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(ping.statusCode).toBe(200);
  });

  it('durée hors liste refusée', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await post(app, '/api/admin/settings/mcp', { tokenLifetimeDays: 7 });
    expect(res.statusCode).toBe(400);
  });

  it('révoquer le jeton de quelqu’un d’autre', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await post(app, '/api/admin/mcp/tokens/delete', { id: tokenDoc(BOB, TOKEN_B).id });
    expect(res.statusCode).toBe(200);
    expect(res.json().tokens.map((t) => t.email)).toEqual([ALICE]);
    const ping = await rpc(app, { jsonrpc: '2.0', id: 1, method: 'ping' }, { token: TOKEN_B });
    expect(ping.statusCode).toBe(401);
  });
});
