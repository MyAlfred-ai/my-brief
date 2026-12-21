/**
 * Administration → Après la réunion → Serveur MCP. Réservé aux administrateurs.
 *
 *   GET  /admin/settings/mcp         réglages + tous les jetons de l'installation
 *   POST /admin/settings/mcp         ouvrir/fermer, ce qui est exposé, durée des jetons
 *   POST /admin/mcp/tokens/delete    révoquer le jeton de n'importe qui
 *
 * L'administrateur ne CRÉE pas de jeton pour autrui : un jeton lit les
 * réunions de son auteur, c'est à lui de le donner à un assistant (Réglages →
 * Accès MCP). Il voit en revanche qui en a, à quoi chacun sert (son nom, le
 * dernier client annoncé) et quand il a servi — et peut en couper un.
 *
 * Fermer le service ne supprime aucun jeton : le rouvrir les rend valides
 * (sauf expiration). Pour couper un accès pour de bon, révoquer.
 */
import { requireAdmin } from '../../lib/rbac.js';
import { fail } from '../../lib/errors.js';
import { MCP_TOKEN_LIFETIMES } from '../../lib/mcp/settings.js';
import { listTools } from '../../lib/mcp/tools.js';

const settingsBody = {
  type: 'object',
  additionalProperties: false,
  properties: {
    enabled: { type: 'boolean' },
    transcripts: { type: 'boolean' },
    summaries: { type: 'boolean' },
    tokenLifetimeDays: { type: 'integer', enum: MCP_TOKEN_LIFETIMES },
  },
};

const deleteBody = {
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: { id: { type: 'string', minLength: 1, maxLength: 64 } },
};

export default function adminMcpRoutes(app) {
  const view = async () => {
    const settings = await app.mcpSettings.get({ withMeta: true });
    return {
      settings,
      // Ce qu'un assistant voit, avec CES réglages : l'écran le montre tel
      // que le serveur le décide, pas une liste recopiée.
      tools: listTools(settings).map(({ name, title }) => ({ name, title })),
      tokens: await app.mcpTokens.listAll(),
    };
  };

  app.get('/settings/mcp', async (req, reply) => {
    if (!requireAdmin(req, reply)) return undefined;
    return view();
  });

  app.post('/settings/mcp', { schema: { body: settingsBody } }, async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return undefined;
    await app.mcpSettings.update(req.body || {}, { actor: admin.email });
    req.log?.info({ admin: admin.email, patch: req.body }, 'mcp : réglages modifiés');
    return view();
  });

  app.post('/mcp/tokens/delete', { schema: { body: deleteBody } }, async (req, reply) => {
    const admin = requireAdmin(req, reply);
    if (!admin) return undefined;
    const removed = await app.mcpTokens.remove(req.body.id);
    if (!removed) return fail(reply, 404, 'mcp_token_not_found');
    req.log?.info(
      { admin: admin.email, owner: removed.email, tokenId: removed.id },
      'mcp : jeton révoqué par un administrateur',
    );
    return view();
  });
}
