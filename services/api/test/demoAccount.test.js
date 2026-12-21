/**
 * Compte de démonstration (lib/quota.js, routes/admin/users.js) : une
 * enveloppe de minutes, comptée depuis le début de la démo, jamais
 * renouvelée, qui remplace le quota du groupe. Même modèle que MIA.
 */
import { describe, it, expect, vi } from 'vitest';
import { buildTestApp, identityHeaders, userDoc, groupDoc, defaultGroupDoc } from './helpers.js';
import { demoAllowance, deletedUsageTrace, DELETED_USAGE_COLLECTION } from '../lib/quota.js';

const ADMIN = 'patron@client.fr';
const DEMO = 'prospect@client.fr';
const SALES = 'g-sales';
const NOW = new Date('2026-09-25T10:00:00.000Z');

const meeting = (email, date, seconds) => ({
  meetingId: `m-${date}-${seconds}`,
  email,
  emailLower: email.toLowerCase(),
  lastConnecion: date,
  now: date,
  meetingDuration: seconds,
});

const post = (app, url, body, email = ADMIN) =>
  app.inject({
    method: 'POST',
    url,
    headers: { ...identityHeaders(email), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const get = (app, url, email = DEMO) =>
  app.inject({ method: 'GET', url, headers: identityHeaders(email) });

const atNow = async (fn) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(NOW);
    return await fn();
  } finally {
    vi.useRealTimers();
  }
};

/** Démo de 60 min commencée en août, dans un groupe à 600 min par mois. */
const demoSeed = () => ({
  user: [
    userDoc(ADMIN, { role: 'admin' }),
    userDoc(DEMO, {
      groupIds: [SALES],
      demoMinutes: 60,
      demoStartedAt: '2026-08-10T00:00:00.000Z',
    }),
  ],
  userGroups: [defaultGroupDoc(), groupDoc(SALES, { meetingMinutesPerMonth: 600 })],
  resume: [
    meeting(DEMO, '2026-08-01T09:00:00.000Z', 90 * 60), // avant la démo : ne compte pas
    meeting(DEMO, '2026-08-20T09:00:00.000Z', 40 * 60), // le mois dernier : compte
    meeting(DEMO, '2026-09-03T09:00:00.000Z', 15 * 60),
  ],
});

describe('demoAllowance', () => {
  it('lit l enveloppe, jamais sur un administrateur', () => {
    expect(demoAllowance(userDoc(DEMO, { demoMinutes: 30 }))).toBe(30);
    expect(demoAllowance(userDoc(DEMO))).toBeNull();
    expect(demoAllowance(userDoc(DEMO, { demoMinutes: 0 }))).toBeNull();
    expect(demoAllowance(userDoc(ADMIN, { role: 'admin', demoMinutes: 30 }))).toBeNull();
  });
});

describe('l enveloppe de démo', () => {
  it('compte depuis le début de la démo, sur plusieurs mois, à la place du quota du groupe', async () => {
    const { app } = buildTestApp({ seed: demoSeed() });
    const status = await app.quota.statusFor({ email: DEMO }, NOW);
    expect(status).toMatchObject({
      unlimited: false,
      limitMinutes: 60,
      usedMinutes: 55,
      remainingMinutes: 5,
      exhausted: false,
      demo: { startedAt: '2026-08-10T00:00:00.000Z' },
    });
  });

  it('épuisée, elle refuse le démarrage d une réunion, même au mois suivant', () =>
    atNow(async () => {
      const seed = demoSeed();
      seed.resume.push(meeting(DEMO, '2026-09-10T09:00:00.000Z', 5 * 60));
      const { app } = buildTestApp({ seed });
      expect((await get(app, '/api/quota')).json()).toMatchObject({ exhausted: true });
      expect((await get(app, '/api/tempkey')).statusCode).toBe(409);
    }));

  it('une réunion supprimée laisse une trace sans échéance, qui compte encore', () =>
    atNow(async () => {
      const seed = demoSeed();
      const { app, db } = buildTestApp({ seed });
      const target = seed.resume[1]; // le 20 août : mois fini
      expect(
        (await post(app, '/api/history/delete', { meetingId: target.meetingId }, DEMO)).statusCode,
      ).toBe(200);
      const traces = db.data.get(DELETED_USAGE_COLLECTION) || [];
      expect(traces).toHaveLength(1);
      expect(traces[0]).not.toHaveProperty('expiresAt');
      expect((await get(app, '/api/quota')).json()).toMatchObject({ usedMinutes: 55 });
    }));

  it('un compte ordinaire garde sa trace limitée au mois', () => {
    const doc = meeting(DEMO, '2026-09-03T09:00:00.000Z', 600);
    expect(deletedUsageTrace(DEMO, doc, NOW).expiresAt).toBeInstanceOf(Date);
    expect(deletedUsageTrace(DEMO, meeting(DEMO, '2026-08-20T09:00:00.000Z', 600), NOW)).toBeNull();
    expect(
      deletedUsageTrace(DEMO, meeting(DEMO, '2026-08-20T09:00:00.000Z', 600), NOW, { demo: true }),
    ).toBeTruthy();
  });

  it('la page Crédit de temps de l administration lit l enveloppe', () =>
    atNow(async () => {
      const { app } = buildTestApp({ seed: demoSeed() });
      const res = await get(app, '/api/admin/stats/credits', ADMIN);
      const account = res.json().accounts.find((a) => a.email === DEMO);
      expect(account).toMatchObject({ limitMinutes: 60, remainingMinutes: 5, pace: null });
      expect(account.demo).toEqual({ startedAt: '2026-08-10T00:00:00.000Z' });
    }));
});

describe('l administration des comptes de démo', () => {
  const seed = () => ({ user: [userDoc(ADMIN, { role: 'admin' }), userDoc(DEMO)] });

  it('crée un compte de démo : l enveloppe commence à sa création', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const res = await post(app, '/api/admin/users/create', {
      email: 'nouveau@client.fr',
      demoMinutes: 120,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().user.demoMinutes).toBe(120);
    expect(res.json().user.demoStartedAt).toBeTruthy();
  });

  it('refuse une démo sur un administrateur', async () => {
    const { app } = buildTestApp({ seed: seed() });
    const created = await post(app, '/api/admin/users/create', {
      email: 'chef@client.fr',
      role: 'admin',
      demoMinutes: 120,
    });
    expect(created.statusCode).toBe(400);
    expect(created.json().error).toBe('demo_admin');
    await post(app, '/api/admin/users/update', { email: DEMO, demoMinutes: 30 });
    const promoted = await post(app, '/api/admin/users/update', { email: DEMO, role: 'admin' });
    expect(promoted.statusCode).toBe(409);
    expect(promoted.json().error).toBe('demo_admin');
  });

  it('change l enveloppe sans redémarrer la démo, puis convertit en compte ordinaire', async () => {
    const { app, db } = buildTestApp({ seed: seed() });
    const started = (
      await post(app, '/api/admin/users/update', { email: DEMO, demoMinutes: 30 })
    ).json().user;
    expect(started.demoMinutes).toBe(30);
    const changed = (
      await post(app, '/api/admin/users/update', { email: DEMO, demoMinutes: 90 })
    ).json().user;
    expect(changed).toMatchObject({ demoMinutes: 90, demoStartedAt: started.demoStartedAt });
    const converted = (
      await post(app, '/api/admin/users/update', { email: DEMO, demoMinutes: null })
    ).json().user;
    expect(converted).toMatchObject({ demoMinutes: null, demoStartedAt: null });
    const doc = db.data.get('user').find((u) => u.emailLower === DEMO);
    expect(doc).not.toHaveProperty('demoMinutes');
  });
});
