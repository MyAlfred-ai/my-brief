/**
 * Serveur MCP de MyBrief — `POST /api/mcp`.
 *
 * L'adresse qu'on donne à un client MCP (MIA, Claude, ChatGPT, Cursor…) pour
 * qu'il lise les réunions d'une personne : https://<domaine>/api/mcp, avec
 * l'en-tête `Authorization: Bearer mbf_…` — un jeton créé dans Réglages →
 * Accès MCP (lib/mcp/tokens.js), ou obtenu par la connexion OAuth
 * (lib/mcp/oauth.js, routes/mcpOAuth.js). Protocole : lib/mcp/protocol.js ;
 * outils : lib/mcp/tools.js.
 *
 * ── Hors du contexte /api, et pourquoi ──────────────────────────────────────
 * La route est montée À CÔTÉ du `register({prefix:'/api'})` d'app.js, pas
 * dedans : les crochets d'authPlugin n'y passent pas. Ils résoudraient une
 * identité de navigateur (cookie, en-têtes OIDC) qui n'a rien à faire ici, et
 * refuseraient le corps d'un appel « anonyme » avant que le jeton ait été lu.
 * L'identité est ici celle du PROPRIÉTAIRE DU JETON, relue en base à chaque
 * appel : un compte désactivé ou supprimé perd son accès au prochain appel.
 * C'est l'exception à « toute route commence par requireEmail »
 * (documentations/ARCHITECTURE.md §3.2).
 *
 * Côté Traefik, un routeur dédié (`Path(/api/mcp)`, priorité au-dessus du
 * routeur Bearer du mobile) l'envoie à l'API avec `noident` : sans lui, le
 * jeton partirait au ForwardAuth mobile, qui le refuserait
 * (test/traefikWiring.test.js).
 *
 * ── Réponses ───────────────────────────────────────────────────────────────
 *   401  jeton absent, inconnu, expiré, ou compte désactivé — avec
 *        `WWW-Authenticate: Bearer … resource_metadata="…"` : l'adresse des
 *        métadonnées OAuth, comme le veut la spécification. Ce code
 *        n'atteint jamais le navigateur de MyBrief : seul un client MCP
 *        appelle cette adresse (le contrat 401 du frontend ne s'applique pas).
 *   403  service coupé par l'administration (`mcp_disabled`), ou appel venu
 *        d'une autre origine de navigateur (`origin_forbidden`, protection
 *        DNS rebinding demandée par la spécification).
 *   405  GET (aucun flux SSE n'est proposé) et DELETE (aucune session).
 *   429  trop d'appels pour ce jeton, ou trop de jetons refusés depuis cette IP.
 */
import { fail } from '../lib/errors.js';
import { isSameOrigin } from '../lib/auth/originCheck.js';
import { createRateLimiter } from '../lib/auth/rateLimit.js';
import {
  handleMessage,
  MCP_PROTOCOL_VERSIONS,
  rpcError,
  RPC_INVALID_REQUEST,
} from '../lib/mcp/protocol.js';
import { wwwAuthenticate } from '../lib/mcp/oauth.js';

export const MCP_PATH = '/api/mcp';

/** Un message JSON-RPC d'outil tient en quelques Ko. */
export const MCP_BODY_LIMIT = 256 * 1024;

/** Messages d'un même POST (lot JSON-RPC, protocole 2025-03-26). */
const BATCH_MAX = 20;

function bearerOf(req) {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
  return match ? match[1] : '';
}

export default function mcpRoutes(app) {
  app.decorateRequest('mcp', null);
  const callsByToken = createRateLimiter(app.config.rateLimits.mcpCallsByToken);
  const refusalsByIp = createRateLimiter(app.config.rateLimits.mcpRefusalsByIp);
  app.addHook('onClose', async () => {
    callsByToken.stop();
    refusalsByIp.stop();
  });

  const refuse = (req, reply) => {
    const ip = req.ip || 'unknown';
    if (!refusalsByIp.hit(ip).allowed) {
      req.log?.warn({ ip }, 'mcp : rafale de jetons refusés');
      return fail(reply, 429, 'too_many_requests');
    }
    // `resource_metadata` : c'est par là qu'un assistant découvre qu'il peut
    // se connecter par OAuth (spécification MCP, RFC 9728 §5.1).
    reply.header('www-authenticate', wwwAuthenticate(req));
    return fail(reply, 401, 'unauthenticated');
  };

  /**
   * Le jeton est vérifié dans `onRequest`, AVANT la lecture du corps : un
   * appel sans jeton valide ne fait lire aucun octet (même règle que les
   * routes du navigateur, test/anonymousBody.test.js). L'identité retenue est
   * le PROPRIÉTAIRE du jeton, relu en base : désactivé ou supprimé, refusé.
   */
  const authenticate = async (req, reply) => {
    if (!isSameOrigin(req)) return fail(reply, 403, 'origin_forbidden');
    const token = await app.mcpTokens.resolve(bearerOf(req));
    const user = token ? await app.users.findByEmailLower(token.emailLower) : null;
    if (!token || !user || user.disabled) return refuse(req, reply);
    req.mcp = { token, user };
    return undefined;
  };

  app.post(MCP_PATH, { bodyLimit: MCP_BODY_LIMIT, onRequest: authenticate }, async (req, reply) => {
    const { token, user } = req.mcp;
    const settings = await app.mcpSettings.get();
    if (!settings.enabled) return fail(reply, 403, 'mcp_disabled');

    const quota = callsByToken.hit(token.id);
    if (!quota.allowed) {
      reply.header('retry-after', String(quota.retryAfterSec));
      return fail(reply, 429, 'too_many_requests', { retryAfter: quota.retryAfterSec });
    }

    // Version annoncée en en-tête après `initialize` : une version inconnue
    // est refusée (spécification). Absente : le client parle 2025-03-26 ou
    // avant, on l'accepte.
    const version = String(req.headers['mcp-protocol-version'] || '');
    if (version && !MCP_PROTOCOL_VERSIONS.includes(version)) {
      return fail(reply, 400, 'mcp_protocol_version_unsupported');
    }

    let client = '';
    const ctx = {
      app,
      email: user.email,
      name: user.name || '',
      settings,
      log: req.log,
      onInitialize: (info) => {
        client = [info?.name, info?.version].filter((v) => typeof v === 'string').join(' ');
      },
    };

    const body = req.body;
    const batch = Array.isArray(body);
    const messages = batch ? body : [body];
    if (messages.length === 0 || messages.length > BATCH_MAX) {
      return reply.code(400).send(rpcError(null, RPC_INVALID_REQUEST, 'Invalid Request'));
    }
    const replies = [];
    for (const message of messages) {
      const answer = await handleMessage(message, ctx);
      if (answer) replies.push(answer);
    }
    await app.mcpTokens.touch(token, { client });

    // Notifications et réponses seules : acquittées, sans corps.
    if (replies.length === 0) return reply.code(202).send();
    return reply
      .code(200)
      .type('application/json')
      .send(batch ? replies : replies[0]);
  });

  const notAllowed = (req, reply) => {
    reply.header('allow', 'POST');
    return fail(reply, 405, 'method_not_allowed');
  };
  app.get(MCP_PATH, { onRequest: authenticate }, notAllowed);
  app.delete(MCP_PATH, { onRequest: authenticate }, notAllowed);
}
