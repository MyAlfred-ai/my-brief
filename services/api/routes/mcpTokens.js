/**
 * Réglages → Accès MCP : les jetons qu'une personne donne à ses assistants.
 *
 *   GET  /mcp/tokens          le service est-il ouvert, ce qu'il expose, mes jetons
 *   POST /mcp/tokens/create   un jeton de plus — rendu EN CLAIR une seule fois
 *   POST /mcp/tokens/delete   révoquer l'un des miens
 *
 * Le serveur MCP lui-même est routes/mcp.js. Ces routes-ci sont celles du
 * navigateur : elles passent par authPlugin et commencent par `requireEmail`.
 *
 * Service coupé : la liste répond quand même (l'écran dit pourquoi rien ne
 * marche, et laisse révoquer), mais la création est refusée en 409 — jamais
 * 401/403, que le frontend lirait comme une perte de session.
 */
import { requireEmail } from '../lib/identity.js';
import { fail } from '../lib/errors.js';
import { MCP_TOKEN_NAME_MAX, MCP_TOKENS_PER_USER } from '../lib/mcp/tokens.js';

const createBody = {
  type: 'object',
  additionalProperties: false,
  properties: { name: { type: 'string', maxLength: MCP_TOKEN_NAME_MAX * 2 } },
};

const deleteBody = {
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: { id: { type: 'string', minLength: 1, maxLength: 64 } },
};

export default function mcpTokensRoutes(app) {
  const view = async (email) => {
    const settings = await app.mcpSettings.get();
    return {
      enabled: settings.enabled,
      transcripts: settings.transcripts,
      summaries: settings.summaries,
      tokenLifetimeDays: settings.tokenLifetimeDays,
      max: MCP_TOKENS_PER_USER,
      tokens: await app.mcpTokens.listFor(email),
    };
  };

  app.get('/mcp/tokens', async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    return view(email);
  });

  app.post('/mcp/tokens/create', { schema: { body: createBody } }, async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const settings = await app.mcpSettings.get();
    if (!settings.enabled) return fail(reply, 409, 'mcp_disabled');
    if ((await app.mcpTokens.countFor(email)) >= MCP_TOKENS_PER_USER) {
      return fail(reply, 409, 'mcp_tokens_limit', { max: MCP_TOKENS_PER_USER });
    }
    const { token, item } = await app.mcpTokens.create(email, {
      name: req.body?.name,
      lifetimeDays: settings.tokenLifetimeDays,
    });
    req.log?.info({ email, tokenId: item.id }, 'mcp : jeton créé');
    return { token, item, ...(await view(email)) };
  });

  app.post('/mcp/tokens/delete', { schema: { body: deleteBody } }, async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const removed = await app.mcpTokens.removeFor(email, req.body.id);
    if (!removed) return fail(reply, 404, 'mcp_token_not_found');
    req.log?.info({ email, tokenId: req.body.id }, 'mcp : jeton révoqué');
    return view(email);
  });
}
