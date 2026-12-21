/**
 * Sonde de santé `/api/health` : la base répond-elle ?
 *
 * Ce qui compte ici : le 2026-11-23, Mongo est mort sur une instance client (disque plein)
 * et l'application a servi des 500 pendant deux jours sans que rien ne le
 * signale — `/api/ping` ne touche pas la base, il restait vert. Cette sonde
 * est lue par la supervision (myMonitor, format `application/health+json`) :
 * elle doit dire `fail` quand la base ne répond pas, vite, et sans rien
 * révéler de l'infrastructure — elle est publique.
 */
import { describe, it, expect } from 'vitest';
import { buildTestApp } from './helpers.js';
import { checkDatabase } from '../lib/health.js';

describe('GET /api/health', () => {
  it('répond pass, au format health+json, sans identité', async () => {
    const { app, db } = buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/health\+json/);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json();
    expect(body.status).toBe('pass');
    expect(body.checks['mongo:responseTime'][0]).toMatchObject({
      status: 'pass',
      observedUnit: 'ms',
    });
    // La base a vraiment été interrogée — une sonde qui répondrait « pass »
    // sans la toucher redonnerait le /api/ping qui a laissé passer la panne.
    expect(db.calls).toContainEqual({ op: 'command', cmd: { ping: 1 } });
  });

  it('répond 503 fail quand la base ne répond pas, sans divulguer la cause', async () => {
    const { app, db } = buildTestApp();
    db.failNext('command', new Error('getaddrinfo EAI_AGAIN mongo'));
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(res.headers['content-type']).toMatch(/^application\/health\+json/);
    const body = res.json();
    expect(body.status).toBe('fail');
    expect(body.error).toBe('db_unavailable');
    expect(body.checks['mongo:responseTime'][0].status).toBe('fail');
    expect(res.body).not.toMatch(/EAI_AGAIN|getaddrinfo/);
  });
});

describe('checkDatabase', () => {
  it('borne l’attente : une base muette donne fail, pas une sonde pendue', async () => {
    const silent = { command: () => new Promise(() => {}) };
    const started = Date.now();
    const result = await checkDatabase(silent, { timeoutMs: 30 });
    expect(result).toMatchObject({ status: 'fail', reason: 'timeout' });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('mesure le temps de réponse quand la base répond', async () => {
    const result = await checkDatabase({ command: async () => ({ ok: 1 }) }, { timeoutMs: 1000 });
    expect(result.status).toBe('pass');
    expect(Number.isInteger(result.ms)).toBe(true);
  });
});
