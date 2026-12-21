/**
 * Santé de l'API vue de la supervision : la base répond-elle ?
 *
 * `/api/ping` dit seulement que le processus répond — c'est voulu, il sert de
 * HEALTHCHECK Docker et de sonde de session au frontend. Le 2026-11-23, Mongo
 * est mort sur une instance client (disque plein) : `/api/ping` est resté vert deux jours
 * pendant que toutes les autres routes répondaient 500. `/api/health` interroge
 * la base, pour qu'une supervision externe (myMonitor) le voie.
 *
 * L'attente est BORNÉE : sans borne, le pilote Mongo attend la sélection d'un
 * serveur jusqu'à 30 s, plus que le délai de la supervision (10 s) — la panne
 * se lirait « sonde injoignable » au lieu de « base en panne ».
 */

/** Délai au-delà duquel une base muette est déclarée en panne. */
export const HEALTH_DB_TIMEOUT_MS = 2000;

/**
 * Ping de la base, borné dans le temps. Ne lève jamais.
 *
 * @param {{ command: (cmd: object) => Promise<unknown> }} db
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{status: 'pass', ms: number} | {status: 'fail', reason: 'timeout' | 'error', ms: number, err?: unknown}>}
 */
export async function checkDatabase(db, { timeoutMs = HEALTH_DB_TIMEOUT_MS } = {}) {
  const started = Date.now();
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ status: 'fail', reason: 'timeout' }), timeoutMs);
  });
  const ping = Promise.resolve()
    .then(() => db.command({ ping: 1 }))
    .then(
      () => ({ status: 'pass' }),
      (err) => ({ status: 'fail', reason: 'error', err }),
    );
  try {
    const result = await Promise.race([ping, timeout]);
    return { ...result, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}
