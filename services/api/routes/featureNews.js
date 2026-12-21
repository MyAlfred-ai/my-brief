/**
 * Nouveautés MAJEURES — la fenêtre « Quoi de neuf » montrée une seule fois à
 * chaque compte (src/components/news/FeatureNews.svelte, catalogue
 * src/config/majorFeatures.js).
 *
 *   GET  /api/feature-news        ce que le compte a déjà vu, depuis quand il
 *                                 existe, et ce qui conditionne une nouveauté
 *   POST /api/feature-news/seen   { ids } : montrées, à ne plus montrer
 *
 * Le CLIENT décide quoi montrer : textes, schémas animés et dates de
 * publication vivent avec lui (src/whats-new.json). Le serveur ne garde que ce
 * qu'il est seul à savoir : la liste déjà vue — par compte, pour qu'une
 * fenêtre vue sur l'ordinateur ne revienne pas sur le téléphone —, la date de
 * création du compte (un compte neuf découvre tout, rien ne lui est
 * « nouveau ») et les réglages d'organisation qu'une nouveauté suppose
 * (`mcp` : le serveur MCP est ouvert).
 *
 * Ne lève jamais côté client : une panne ne coûte qu'une fenêtre qui ne
 * s'ouvre pas.
 */
import { requireEmail } from '../lib/identity.js';
import { featureNewsSeenOf, normalizeEmail } from '../lib/repositories/users.js';

/** Identifiant d'une entrée de NOUVEAUTES.md (scripts/whats-new-lib.mjs). */
const ID_PATTERN = '^[a-z0-9][a-z0-9-]{0,79}$';

const seenBody = {
  type: 'object',
  required: ['ids'],
  additionalProperties: false,
  properties: {
    ids: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      items: { type: 'string', pattern: ID_PATTERN },
    },
  },
};

export default function featureNewsRoutes(app) {
  app.get('/feature-news', async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const doc = await app.users.findByEmailLower(normalizeEmail(email));
    const mcp = await app.mcpSettings.get();
    return {
      seen: featureNewsSeenOf(doc),
      since: doc?.createdAt || null,
      conditions: { mcp: !!mcp.enabled },
    };
  });

  app.post('/feature-news/seen', { schema: { body: seenBody } }, async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const seen = await app.users.markFeatureNewsSeen(normalizeEmail(email), req.body.ids);
    return { seen };
  });
}
