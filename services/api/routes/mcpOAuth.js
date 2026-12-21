/**
 * Connexion OAuth au serveur MCP — les routes. Le pourquoi et les règles :
 * lib/mcp/oauth.js.
 *
 * ── Publiques, appelées par l'assistant de serveur à serveur ────────────────
 * Montées HORS du contexte /api (comme routes/mcp.js) : aucun cookie n'y
 * vient, et c'est voulu — un corps anonyme y est la norme. Chacune a sa
 * propre limite de corps et de débit. Exceptions à « toute route commence par
 * requireEmail », listées dans documentations/ARCHITECTURE.md §3.2.
 *
 *   GET  /.well-known/oauth-protected-resource[/api/mcp]   RFC 9728
 *   GET  /.well-known/oauth-authorization-server           RFC 8414
 *   POST /api/mcp-oauth/register                           RFC 7591
 *   POST /api/mcp-oauth/token                              RFC 6749 §4.1.3, §6
 *
 * Leurs erreurs suivent les RFC (`{ error: 'invalid_grant', … }`) : un vrai
 * code HTTP et un slug, ce qui est aussi le contrat du dépôt.
 *
 * ── Du navigateur, pour l'écran de consentement ─────────────────────────────
 *   POST /api/mcp-oauth/request   la demande est-elle valable ? que montrer ?
 *   POST /api/mcp-oauth/approve   autoriser ou refuser → adresse où repartir
 *
 * Routes ordinaires (authPlugin, `requireEmail`) : c'est la session MyBrief
 * de la personne qui dit à qui l'accès est donné. Jamais 401/403 pour un
 * refus métier : 404/400/409, avec `redirect` quand l'adresse de retour est
 * sûre — l'écran laisse alors revenir à l'assistant.
 */
import { requireEmail } from '../lib/identity.js';
import { fail } from '../lib/errors.js';
import { createRateLimiter } from '../lib/auth/rateLimit.js';
import {
  AUTHORIZE_PARAMS,
  AUTHORIZATION_SERVER_PATH,
  MCP_OAUTH_REGISTER_PATH,
  MCP_OAUTH_TOKEN_PATH,
  MCP_SCOPE,
  PROTECTED_RESOURCE_PATH,
  authorizationServerMetadata,
  canonicalUrl,
  checkAuthorizeRequest,
  parseRegistration,
  protectedResourceMetadata,
  redirectLabel,
  verifyPkce,
  withParams,
} from '../lib/mcp/oauth.js';

/** Enregistrement et échange de jeton : quelques champs courts. */
export const MCP_OAUTH_BODY_LIMIT = 16 * 1024;

const METADATA_CACHE = 'public, max-age=300';

// ── Publiques ───────────────────────────────────────────────────────────────

export function mcpOAuthPublicRoutes(app) {
  const registerByIp = createRateLimiter(app.config.rateLimits.mcpOAuthRegisterByIp);
  const tokenByIp = createRateLimiter(app.config.rateLimits.mcpOAuthTokenByIp);
  app.addHook('onClose', async () => {
    registerByIp.stop();
    tokenByIp.stop();
  });

  const resourceMetadata = async (req, reply) => {
    reply.header('cache-control', METADATA_CACHE);
    return protectedResourceMetadata(req);
  };
  app.get(PROTECTED_RESOURCE_PATH, resourceMetadata);
  app.get(`${PROTECTED_RESOURCE_PATH}/api/mcp`, resourceMetadata);
  app.get(AUTHORIZATION_SERVER_PATH, async (req, reply) => {
    reply.header('cache-control', METADATA_CACHE);
    return authorizationServerMetadata(req);
  });

  // Contexte à part : l'analyseur de formulaire (RFC 6749 impose
  // `application/x-www-form-urlencoded` à /token) ne concerne que ces routes.
  app.register(async (scope) => {
    scope.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string', bodyLimit: MCP_OAUTH_BODY_LIMIT },
      (_req, body, done) => {
        done(null, Object.fromEntries(new URLSearchParams(String(body))));
      },
    );

    const limited = (limiter) => (req, reply, done) => {
      const quota = limiter.hit(req.ip || 'unknown');
      if (quota.allowed) return done();
      reply.header('retry-after', String(quota.retryAfterSec));
      reply.code(429).send({ error: 'too_many_requests', retryAfter: quota.retryAfterSec });
      return undefined;
    };

    scope.post(
      MCP_OAUTH_REGISTER_PATH,
      { bodyLimit: MCP_OAUTH_BODY_LIMIT, onRequest: limited(registerByIp) },
      async (req, reply) => {
        reply.header('cache-control', 'no-store');
        const settings = await app.mcpSettings.get();
        if (!settings.enabled) return fail(reply, 403, 'mcp_disabled');
        const parsed = parseRegistration(req.body);
        if (!parsed.ok) {
          return fail(reply, 400, parsed.error, { error_description: parsed.description });
        }
        const client = await app.mcpOAuthClients.register(parsed.value);
        req.log?.info({ clientId: client.clientId }, 'mcp oauth : client enregistré');
        return reply.code(201).send({
          client_id: client.clientId,
          client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        });
      },
    );

    scope.post(
      MCP_OAUTH_TOKEN_PATH,
      { bodyLimit: MCP_OAUTH_BODY_LIMIT, onRequest: limited(tokenByIp) },
      async (req, reply) => {
        reply.header('cache-control', 'no-store').header('pragma', 'no-cache');
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const str = (key) => (typeof body[key] === 'string' ? body[key] : '');
        const refuse = (status, error, description) =>
          reply
            .code(status)
            .send({ error, ...(description ? { error_description: description } : {}) });

        const clientId = str('client_id') || basicClientId(req);
        const client = await app.mcpOAuthClients.find(clientId);
        if (!client) return refuse(401, 'invalid_client');
        const settings = await app.mcpSettings.get();
        if (!settings.enabled) return refuse(403, 'mcp_disabled');

        const grantType = str('grant_type');
        let issued;
        if (grantType === 'authorization_code') {
          if (!str('code') || !str('redirect_uri') || !str('code_verifier')) {
            return refuse(400, 'invalid_request', 'code, redirect_uri, code_verifier');
          }
          const code = await app.mcpOAuthCodes.consume(str('code'));
          if (
            !code ||
            code.clientId !== client.clientId ||
            code.redirectUri !== str('redirect_uri') ||
            !verifyPkce(str('code_verifier'), code.codeChallenge)
          ) {
            return refuse(400, 'invalid_grant');
          }
          // `resource` (RFC 8707) : s'il a été nommé au consentement, l'échange
          // ne peut pas en viser une autre.
          if (code.resource && str('resource') && canonicalUrl(str('resource')) !== code.resource) {
            return refuse(400, 'invalid_target');
          }
          const user = await app.users.findByEmailLower(code.emailLower);
          if (!user || user.disabled) return refuse(400, 'invalid_grant');
          issued = await app.mcpTokens.createGrant(user.email, {
            clientId: client.clientId,
            clientName: client.clientName,
            redirectUri: code.redirectUri,
            resource: code.resource,
            lifetimeDays: settings.tokenLifetimeDays,
          });
          req.log?.info(
            { email: user.email, clientId: client.clientId },
            'mcp oauth : accès accordé',
          );
        } else if (grantType === 'refresh_token') {
          if (!str('refresh_token')) return refuse(400, 'invalid_request', 'refresh_token');
          const rotated = await app.mcpTokens.refreshGrant(str('refresh_token'), {
            clientId: client.clientId,
          });
          if (!rotated) return refuse(400, 'invalid_grant');
          const user = await app.users.findByEmailLower(rotated.doc.emailLower);
          if (!user || user.disabled) return refuse(400, 'invalid_grant');
          issued = rotated;
        } else {
          return refuse(400, 'unsupported_grant_type');
        }
        await app.mcpOAuthClients.touch(client);
        return {
          access_token: issued.accessToken,
          token_type: 'Bearer',
          expires_in: issued.expiresIn,
          refresh_token: issued.refreshToken,
          scope: MCP_SCOPE,
        };
      },
    );
  });
}

/** `client_id` d'un en-tête `Authorization: Basic` (client_secret_basic). */
function basicClientId(req) {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(String(req.headers.authorization || ''));
  if (!match) return '';
  try {
    const decoded = Buffer.from(match[1], 'base64').toString('utf8');
    return decodeURIComponent(decoded.split(':')[0] || '');
  } catch {
    return '';
  }
}

// ── Écran de consentement (navigateur) ──────────────────────────────────────

const paramsSchema = Object.fromEntries(
  AUTHORIZE_PARAMS.map((key) => [key, { type: 'string', maxLength: 2100 }]),
);

const requestBody = {
  type: 'object',
  additionalProperties: false,
  properties: paramsSchema,
};

const approveBody = {
  type: 'object',
  required: ['decision'],
  additionalProperties: false,
  properties: { ...paramsSchema, decision: { type: 'string', enum: ['allow', 'deny'] } },
};

export function mcpOAuthConsentRoutes(app) {
  const refused = (reply, check) =>
    fail(reply, check.status, check.error, check.redirect ? { redirect: check.redirect } : {});

  app.post('/mcp-oauth/request', { schema: { body: requestBody } }, async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const check = await checkAuthorizeRequest(app, req, req.body);
    if (!check.ok) return refused(reply, check);
    const { client, redirectUri, settings } = check;
    return {
      client: { name: client.clientName, redirectHost: redirectLabel(redirectUri) },
      account: { email, name: req.user?.name || '' },
      exposure: { summaries: settings.summaries, transcripts: settings.transcripts },
      lifetimeDays: settings.tokenLifetimeDays,
      deny: withParams(redirectUri, { error: 'access_denied', state: check.params.state }),
    };
  });

  app.post('/mcp-oauth/approve', { schema: { body: approveBody } }, async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return undefined;
    const check = await checkAuthorizeRequest(app, req, req.body);
    if (!check.ok) return refused(reply, check);
    const { client, redirectUri, params } = check;
    if (req.body.decision === 'deny') {
      req.log?.info({ email, clientId: client.clientId }, 'mcp oauth : accès refusé');
      return { redirect: withParams(redirectUri, { error: 'access_denied', state: params.state }) };
    }
    const code = await app.mcpOAuthCodes.issue(email, {
      clientId: client.clientId,
      redirectUri,
      codeChallenge: params.code_challenge,
      resource: params.resource ? canonicalUrl(params.resource) : '',
    });
    await app.mcpOAuthClients.touch(client);
    return { redirect: withParams(redirectUri, { code, state: params.state }) };
  });
}
