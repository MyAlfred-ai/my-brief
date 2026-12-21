/**
 * Réglages du serveur MCP — Administration → Après la réunion → Serveur MCP.
 *
 * Un document `mcp` dans `appSettings`, à part de lib/repositories/settings.js
 * (déjà le plus gros dépôt du serveur) : comme myBrain, un sujet qui a ses
 * propres routes a son propre dépôt.
 *
 *   enabled        le service répond-il ? COUPÉ à la naissance : ouvrir les
 *                  réunions de chacun à des assistants extérieurs est une
 *                  décision d'organisation, pas un défaut.
 *   transcripts    les transcriptions (ce qui a été DIT, mot pour mot) sont-elles
 *                  lisibles et cherchables ? Ouvert par défaut — c'est là que
 *                  « qui a dit quoi » se retrouve — mais c'est le contenu le plus
 *                  sensible : une organisation peut ne livrer que les comptes
 *                  rendus.
 *   summaries      les comptes rendus, notes et actions.
 *   tokenLifetimeDays  durée de vie d'un jeton créé désormais (0 = sans limite).
 *                  Les jetons déjà créés gardent leur date : la changer ne
 *                  coupe personne en silence.
 */
export const MCP_SETTINGS_KEY = 'mcp';

/** Durées proposées, en jours. 0 = sans expiration. */
export const MCP_TOKEN_LIFETIMES = [30, 90, 180, 365, 0];

export const MCP_DEFAULTS = Object.freeze({
  enabled: false,
  transcripts: true,
  summaries: true,
  tokenLifetimeDays: 90,
});

/**
 * Réglages normalisés : un document absent ou abîmé rend les valeurs de
 * naissance, jamais un `undefined` qu'un appelant lirait comme « coupé ».
 * @param {object|null} doc
 * @param {{withMeta?: boolean}} [context]
 */
export function toPublicMcpSettings(doc, { withMeta = false } = {}) {
  const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
  const lifetime = Number(doc?.tokenLifetimeDays);
  return {
    enabled: bool(doc?.enabled, MCP_DEFAULTS.enabled),
    transcripts: bool(doc?.transcripts, MCP_DEFAULTS.transcripts),
    summaries: bool(doc?.summaries, MCP_DEFAULTS.summaries),
    tokenLifetimeDays: MCP_TOKEN_LIFETIMES.includes(lifetime)
      ? lifetime
      : MCP_DEFAULTS.tokenLifetimeDays,
    ...(withMeta ? { updatedAt: doc?.updatedAt || null, updatedBy: doc?.updatedBy || null } : {}),
  };
}

/** @param {object} db */
export function createMcpSettingsRepo(db) {
  const settings = () => db.collection('appSettings');

  return {
    toPublic: toPublicMcpSettings,

    /**
     * @param {{withMeta?: boolean}} [options] - `updatedBy` est un email
     *   d'administrateur : réservé à l'écran d'administration
     * @returns {Promise<object>} les réglages normalisés
     */
    async get({ withMeta = false } = {}) {
      const doc = await settings().findOne({ key: MCP_SETTINGS_KEY });
      return toPublicMcpSettings(doc, { withMeta });
    },

    /**
     * Champ ABSENT = inchangé. Les valeurs ont été validées par le schéma de
     * la route ; elles sont renormalisées à la lecture.
     * @param {{enabled?: boolean, transcripts?: boolean, summaries?: boolean, tokenLifetimeDays?: number}} patch
     * @param {{actor?: string}} [context] - email de l'administrateur
     */
    async update(patch = {}, { actor = null } = {}) {
      const next = { updatedAt: new Date().toISOString(), updatedBy: actor };
      for (const key of ['enabled', 'transcripts', 'summaries']) {
        if (typeof patch[key] === 'boolean') next[key] = patch[key];
      }
      if (MCP_TOKEN_LIFETIMES.includes(patch.tokenLifetimeDays)) {
        next.tokenLifetimeDays = patch.tokenLifetimeDays;
      }
      await settings().updateOne(
        { key: MCP_SETTINGS_KEY },
        { $set: next, $setOnInsert: { key: MCP_SETTINGS_KEY, createdAt: next.updatedAt } },
        { upsert: true },
      );
      return this.get();
    },
  };
}
