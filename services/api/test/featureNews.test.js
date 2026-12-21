/**
 * Fenêtre « Quoi de neuf » des nouveautés majeures — ce que le serveur garde :
 * la liste vue PAR COMPTE, la date du compte, les conditions d'organisation.
 */
import { describe, it, expect } from 'vitest';
import { buildTestApp, identityHeaders, userDoc } from './helpers.js';
import { FEATURE_NEWS_SEEN_MAX } from '../lib/repositories/users.js';

const ALICE = 'alice@myalfred.ai';
const BOB = 'bob@myalfred.ai';

const seed = ({ mcp = false, alice = {} } = {}) => ({
  user: [
    userDoc(ALICE, { createdAt: '2026-06-01T08:00:00.000Z', ...alice }),
    userDoc(BOB, { createdAt: '2026-12-01T08:00:00.000Z' }),
  ],
  appSettings: mcp ? [{ key: 'mcp', enabled: true, transcripts: false, summaries: true }] : [],
});

const get = (app, email) =>
  app.inject({
    method: 'GET',
    url: '/api/feature-news',
    headers: email ? identityHeaders(email) : {},
  });
const seen = (app, email, ids) =>
  app.inject({
    method: 'POST',
    url: '/api/feature-news/seen',
    headers: { ...(email ? identityHeaders(email) : {}), 'content-type': 'application/json' },
    payload: JSON.stringify({ ids }),
  });

describe('GET /api/feature-news', () => {
  it('rend la liste vue, la date du compte et l’état du serveur MCP', async () => {
    const { app } = buildTestApp({ seed: seed({ alice: { featureNewsSeen: ['workflows'] } }) });
    const res = await get(app, ALICE);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      seen: ['workflows'],
      since: '2026-06-01T08:00:00.000Z',
      conditions: { mcp: false },
    });
    await app.close();
  });

  it('dit le serveur MCP ouvert quand l’administration l’a ouvert', async () => {
    const { app } = buildTestApp({ seed: seed({ mcp: true }) });
    expect((await get(app, BOB)).json().conditions).toEqual({ mcp: true });
    await app.close();
  });

  it('répond sans compte en base : rien de vu, date inconnue', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await get(app, 'claire@myalfred.ai');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ seen: [], since: null });
    await app.close();
  });

  it('exige une session', async () => {
    const { app } = buildTestApp({ seed: seed() });
    expect((await get(app, null)).statusCode).toBe(401);
    await app.close();
  });
});

describe('POST /api/feature-news/seen', () => {
  it('retient les nouveautés vues, par compte et sans doublon', async () => {
    const { app } = buildTestApp({ seed: seed({ alice: { featureNewsSeen: ['workflows'] } }) });
    const first = await seen(app, ALICE, ['serveur-mcp-assistants', 'workflows']);
    expect(first.statusCode).toBe(200);
    expect(first.json().seen).toEqual(['workflows', 'serveur-mcp-assistants']);
    // Relu par le GET suivant — d'un autre appareil, c'est le même compte.
    expect((await get(app, ALICE)).json().seen).toEqual(['workflows', 'serveur-mcp-assistants']);
    // Bob n'a rien vu.
    expect((await get(app, BOB)).json().seen).toEqual([]);
    await app.close();
  });

  it('refuse un identifiant qui n’en est pas un', async () => {
    const { app } = buildTestApp({ seed: seed() });
    for (const ids of [[], ['A majuscule'], [{ $ne: null }], ['x'.repeat(81)]]) {
      expect((await seen(app, ALICE, ids)).statusCode).toBe(400);
    }
    await app.close();
  });

  it('garde au plus les plus récentes', async () => {
    const old = Array.from({ length: FEATURE_NEWS_SEEN_MAX }, (_, i) => `n-${i}`);
    const { app } = buildTestApp({ seed: seed({ alice: { featureNewsSeen: old } }) });
    const list = (await seen(app, ALICE, ['derniere'])).json().seen;
    expect(list).toHaveLength(FEATURE_NEWS_SEEN_MAX);
    expect(list.at(-1)).toBe('derniere');
    expect(list).not.toContain('n-0');
    await app.close();
  });

  it('exige une session, avant de lire le corps', async () => {
    const { app } = buildTestApp({ seed: seed() });
    expect((await seen(app, null, ['workflows'])).statusCode).toBe(401);
    await app.close();
  });
});
