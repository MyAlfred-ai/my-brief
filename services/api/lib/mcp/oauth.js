/**
 * Connexion OAuth au serveur MCP — ce qui permet à un assistant (MIA en mode
 * « Chaque personne se connecte », les connecteurs de Claude ou de ChatGPT)
 * d'obtenir l'accès aux réunions d'une personne SANS qu'elle copie de jeton :
 * l'assistant l'envoie sur MyBrief, elle y autorise l'accès, l'assistant
 * reçoit ses jetons.
 *
 * C'est la spécification d'autorisation de MCP (2025-06-18 et 2025-11-25),
 * réduite à ce qu'elle exige :
 *  - métadonnées de la ressource protégée (RFC 9728) et du serveur
 *    d'autorisation (RFC 8414), publiées sous `/.well-known/` ;
 *  - enregistrement dynamique des clients (RFC 7591) : un assistant
 *    s'inscrit seul, client PUBLIC sans secret ;
 *  - code d'autorisation avec PKCE S256 OBLIGATOIRE, et paramètre `resource`
 *    (RFC 8707) vérifié s'il est présent ;
 *  - jeton de rafraîchissement à rotation (OAuth 2.1 pour un client public).
 *
 * ── Ce qui N'EST PAS fait, et pourquoi ──────────────────────────────────────
 *  - Aucun secret client : un assistant ne saurait pas le garder mieux qu'un
 *    jeton, et MIA s'en passe dès que le serveur n'annonce que `none`.
 *  - Aucun OpenID Connect : MyBrief ne fournit pas d'identité, il donne accès
 *    à des réunions.
 *  - Une seule portée, `mcp` : ce qu'un assistant peut lire est réglé par
 *    l'administration (lib/mcp/settings.js), au moment de l'appel — pas figé
 *    au moment du consentement.
 *
 * ── Ce qui est gardé ────────────────────────────────────────────────────────
 * Comme pour les jetons personnels (lib/mcp/tokens.js) : des empreintes
 * SHA-256, jamais une valeur en clair. Un code vit deux minutes et ne sert
 * qu'une fois ; un client jamais utilisé disparaît au bout de 90 jours.
 *
 * L'écran de consentement est une page du SPA (`/mcp/authorize`,
 * components/mcp/McpAuthorizePage.svelte) : elle sait déjà connecter la
 * personne, parle sa langue et porte la charte. Ses deux appels sont des
 * routes ordinaires du navigateur (routes/mcpOAuth.js).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ownerFields } from '../ownerScope.js';
import { publicOrigin } from '../auth/originCheck.js';

export const MCP_OAUTH_CLIENTS_COLLECTION = 'mcpOAuthClients';
export const MCP_OAUTH_CODES_COLLECTION = 'mcpOAuthCodes';

/** Page du SPA où la personne autorise l'accès — `authorization_endpoint`. */
export const MCP_AUTHORIZE_PAGE = '/mcp/authorize';
/** Appelées par l'assistant, de serveur à serveur, sans cookie. */
export const MCP_OAUTH_REGISTER_PATH = '/api/mcp-oauth/register';
export const MCP_OAUTH_TOKEN_PATH = '/api/mcp-oauth/token';
/** Métadonnées (RFC 9728, RFC 8414) : routées vers l'API par Traefik. */
export const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
export const AUTHORIZATION_SERVER_PATH = '/.well-known/oauth-authorization-server';

/** La seule portée : lire ce que l'administration expose. */
export const MCP_SCOPE = 'mcp';

/** Un code ne fait que l'aller-retour du navigateur à l'assistant. */
export const CODE_TTL_MS = 2 * 60 * 1000;
/** Un jeton d'accès court : révoquer coupe au plus tard au prochain appel. */
export const ACCESS_TTL_SEC = 60 * 60;
/** Un client inutilisé depuis ce délai disparaît (index TTL). */
export const CLIENT_IDLE_MS = 90 * 24 * 60 * 60 * 1000;
/** `lastUsedAt` d'un client n'est réécrit qu'une fois par jour. */
const CLIENT_TOUCH_MS = 24 * 60 * 60 * 1000;

export const CLIENT_NAME_MAX = 80;
const REDIRECT_URIS_MAX = 5;
const REDIRECT_URI_MAX = 2000;
const STATE_MAX = 1000;

/**
 * Schémas qu'une adresse de retour ne peut jamais porter : ils exécutent ou
 * lisent quelque chose dans le navigateur au lieu de rendre la main à une
 * application.
 */
const FORBIDDEN_SCHEMES = new Set([
  'javascript',
  'data',
  'file',
  'vbscript',
  'blob',
  'about',
  'ftp',
  'ws',
  'wss',
  'mailto',
  'tel',
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const sha256 = (value) => createHash('sha256').update(String(value)).digest('hex');
const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** Une ligne de texte, sans caractère de contrôle, bornée. */
export function cleanLine(value, max) {
  return String(value ?? '')
    .replace(
      /[\u{0}-\u{1F}\u{7F}-\u{9F}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2066}-\u{2069}]/gu,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

// ── Adresses ────────────────────────────────────────────────────────────────

/**
 * Origine sous laquelle l'assistant a joint ce serveur. Celle de la REQUÊTE,
 * pas `APP_PUBLIC_URL` : MIA compare la ressource annoncée à l'adresse qu'on
 * lui a donnée, et une installation jointe sous deux noms doit répondre à
 * chacun le sien. Traefik pose `X-Forwarded-Proto` / `-Host`.
 */
export function mcpOrigin(req) {
  return publicOrigin(req, {});
}

/** Adresse canonique du serveur MCP — la « ressource » protégée. */
export function resourceUrl(req) {
  return `${mcpOrigin(req)}/api/mcp`;
}

/**
 * Forme canonique d'une adresse (RFC 8707) : schéma et hôte en minuscules,
 * port par défaut retiré, sans fragment ni barre finale. Vide si invalide.
 */
export function canonicalUrl(value) {
  try {
    // `URL` baisse déjà le schéma et l'hôte et retire le port par défaut ;
    // le chemin et la requête, eux, gardent leur casse.
    const url = new URL(String(value));
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}${url.search}`;
  } catch {
    return '';
  }
}

/** Métadonnées de la ressource protégée (RFC 9728). */
export function protectedResourceMetadata(req) {
  return {
    resource: resourceUrl(req),
    authorization_servers: [mcpOrigin(req)],
    bearer_methods_supported: ['header'],
    scopes_supported: [MCP_SCOPE],
    resource_name: 'MyBrief',
  };
}

/** Métadonnées du serveur d'autorisation (RFC 8414). */
export function authorizationServerMetadata(req) {
  const origin = mcpOrigin(req);
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${MCP_AUTHORIZE_PAGE}`,
    token_endpoint: `${origin}${MCP_OAUTH_TOKEN_PATH}`,
    registration_endpoint: `${origin}${MCP_OAUTH_REGISTER_PATH}`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [MCP_SCOPE],
  };
}

/** En-tête d'un 401 du serveur MCP : où trouver de quoi se connecter. */
export function wwwAuthenticate(req) {
  const metadata = `${mcpOrigin(req)}${PROTECTED_RESOURCE_PATH}/api/mcp`;
  return `Bearer realm="mybrief", resource_metadata="${metadata}"`;
}

// ── Adresses de retour ─────────────────────────────────────────────────────

/**
 * Adresse de retour acceptable à l'enregistrement ? https ; http seulement
 * vers la machine elle-même (applications de bureau, RFC 8252) ; un schéma
 * privé d'application (`cursor://…`) ; jamais de fragment ni d'identifiants.
 */
export function isAcceptableRedirectUri(value) {
  if (typeof value !== 'string' || !value || value.length > REDIRECT_URI_MAX) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || value.includes('#') || url.username || url.password) return false;
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (scheme === 'https') return !!url.hostname;
  if (scheme === 'http') return LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  if (!/^[a-z][a-z0-9+.-]{1,40}$/.test(scheme)) return false;
  return !FORBIDDEN_SCHEMES.has(scheme);
}

function isLoopback(url) {
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
}

/**
 * L'adresse présentée est-elle l'une de celles du client ? Comparaison
 * EXACTE, sauf le port d'une adresse de bouclage, qu'une application de
 * bureau choisit au lancement (RFC 8252 §7.3).
 */
export function matchRedirectUri(registered, presented) {
  if (typeof presented !== 'string' || !presented) return false;
  for (const uri of registered || []) {
    if (uri === presented) return true;
    try {
      const a = new URL(uri);
      const b = new URL(presented);
      if (isLoopback(a) && isLoopback(b)) {
        a.port = '';
        b.port = '';
        if (a.href === b.href) return true;
      }
    } catch {
      /* adresse illisible : pas une correspondance */
    }
  }
  return false;
}

/** Ce que l'écran de consentement montre de l'adresse de retour. */
export function redirectLabel(uri) {
  try {
    const url = new URL(uri);
    return url.host || `${url.protocol}//`;
  } catch {
    return '';
  }
}

/** Adresse de retour + paramètres (code, erreur, state), sans écraser les siens. */
export function withParams(uri, params) {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  return url.toString();
}

// ── PKCE ───────────────────────────────────────────────────────────────────

const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

export function isValidChallenge(value) {
  return typeof value === 'string' && CHALLENGE_RE.test(value);
}

/** base64url(sha256(verifier)) === challenge, en temps constant. */
export function verifyPkce(verifier, challenge) {
  if (typeof verifier !== 'string' || !VERIFIER_RE.test(verifier)) return false;
  if (!isValidChallenge(challenge)) return false;
  const computed = Buffer.from(b64url(createHash('sha256').update(verifier).digest()));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

// ── Demande d'autorisation ─────────────────────────────────────────────────

/** Les paramètres d'une demande que l'écran transmet — et eux seuls. */
export const AUTHORIZE_PARAMS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'state',
  'code_challenge',
  'code_challenge_method',
  'resource',
  'scope',
];

/**
 * Valide une demande d'autorisation. Deux familles d'échec, comme le veut
 * RFC 6749 §4.1.2.1 :
 *  - client inconnu ou adresse de retour non enregistrée : on ne renvoie
 *    personne nulle part (`redirect` absent) — ce serait une redirection
 *    ouverte ;
 *  - le reste : l'adresse est sûre, l'erreur y repart (`redirect`).
 *
 * @returns {Promise<{ok: true, client: object, redirectUri: string, params: object}
 *   | {ok: false, status: number, error: string, redirect?: string}>}
 */
export async function checkAuthorizeRequest(app, req, params) {
  const p = Object.fromEntries(AUTHORIZE_PARAMS.map((k) => [k, String(params?.[k] ?? '')]));
  const client = p.client_id ? await app.mcpOAuthClients.find(p.client_id) : null;
  if (!client) return { ok: false, status: 404, error: 'mcp_oauth_client_unknown' };

  let redirectUri = p.redirect_uri;
  if (!redirectUri && client.redirectUris.length === 1) [redirectUri] = client.redirectUris;
  if (!matchRedirectUri(client.redirectUris, redirectUri)) {
    return { ok: false, status: 400, error: 'mcp_oauth_redirect_mismatch' };
  }

  const back = (oauthError, description) => ({
    ok: false,
    status: 400,
    error: 'mcp_oauth_invalid_request',
    redirect: withParams(redirectUri, {
      error: oauthError,
      error_description: description,
      state: p.state,
    }),
  });
  if (p.response_type !== 'code') return back('unsupported_response_type', 'response_type=code');
  if (p.code_challenge_method !== 'S256' || !isValidChallenge(p.code_challenge)) {
    return back('invalid_request', 'PKCE S256 required');
  }
  if (p.state.length > STATE_MAX) return back('invalid_request', 'state too long');
  if (p.resource && canonicalUrl(p.resource) !== canonicalUrl(resourceUrl(req))) {
    return back('invalid_target', 'unknown resource');
  }

  const settings = await app.mcpSettings.get();
  if (!settings.enabled) {
    return {
      ok: false,
      status: 409,
      error: 'mcp_disabled',
      redirect: withParams(redirectUri, { error: 'access_denied', state: p.state }),
    };
  }
  return { ok: true, client, redirectUri, params: p, settings };
}

// ── Clients ─────────────────────────────────────────────────────────────────

/**
 * Valide une demande d'enregistrement (RFC 7591). Le client est toujours
 * PUBLIC : une autre méthode d'authentification demandée est remplacée par
 * `none`, ce que la réponse dit (la RFC le permet).
 * @returns {{ok: true, value: object} | {ok: false, error: string, description: string}}
 */
export function parseRegistration(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'invalid_client_metadata', description: 'JSON object expected' };
  }
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > REDIRECT_URIS_MAX) {
    return {
      ok: false,
      error: 'invalid_redirect_uri',
      description: `redirect_uris: 1 to ${REDIRECT_URIS_MAX} entries`,
    };
  }
  if (!uris.every(isAcceptableRedirectUri)) {
    return {
      ok: false,
      error: 'invalid_redirect_uri',
      description: 'https, http on loopback, or a private app scheme; no fragment',
    };
  }
  const grantTypes = body.grant_types ?? ['authorization_code'];
  const allowedGrants = ['authorization_code', 'refresh_token'];
  if (
    !Array.isArray(grantTypes) ||
    !grantTypes.includes('authorization_code') ||
    !grantTypes.every((g) => allowedGrants.includes(g))
  ) {
    return {
      ok: false,
      error: 'invalid_client_metadata',
      description: 'grant_types: authorization_code, refresh_token',
    };
  }
  const responseTypes = body.response_types ?? ['code'];
  if (!Array.isArray(responseTypes) || responseTypes.some((r) => r !== 'code')) {
    return { ok: false, error: 'invalid_client_metadata', description: 'response_types: code' };
  }
  return {
    ok: true,
    value: {
      clientName: cleanLine(body.client_name, CLIENT_NAME_MAX) || 'Client MCP',
      redirectUris: [...new Set(uris)],
      grantTypes: [...new Set(['authorization_code', 'refresh_token'])],
    },
  };
}

/** @param {object} db */
export function createMcpOAuthClientsRepo(db) {
  const clients = () => db.collection(MCP_OAUTH_CLIENTS_COLLECTION);
  return {
    /** Inscrit un client ; l'identifiant n'est pas un secret. */
    async register({ clientName, redirectUris }, now = new Date()) {
      const doc = {
        clientId: `mcc_${randomBytes(16).toString('base64url')}`,
        clientName,
        redirectUris,
        createdAt: now.toISOString(),
        lastUsedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + CLIENT_IDLE_MS),
      };
      await clients().insertOne(doc);
      return doc;
    },

    /** Le client, s'il existe encore. Rien d'autre qu'une chaîne n'est cherché. */
    async find(clientId) {
      if (typeof clientId !== 'string' || !/^mcc_[A-Za-z0-9_-]{22}$/.test(clientId)) return null;
      const doc = await clients().findOne({ clientId });
      if (!doc) return null;
      if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) return null;
      return doc;
    },

    /** Le client a servi : il ne disparaîtra pas avant 90 jours d'oubli. */
    async touch(doc, now = new Date()) {
      const last = doc.lastUsedAt ? new Date(doc.lastUsedAt).getTime() : 0;
      if (now.getTime() - last < CLIENT_TOUCH_MS) return;
      await clients().updateOne(
        { clientId: doc.clientId },
        {
          $set: {
            lastUsedAt: now.toISOString(),
            expiresAt: new Date(now.getTime() + CLIENT_IDLE_MS),
          },
        },
      );
    },
  };
}

// ── Codes d'autorisation ───────────────────────────────────────────────────

/** @param {object} db */
export function createMcpOAuthCodesRepo(db) {
  const codes = () => db.collection(MCP_OAUTH_CODES_COLLECTION);
  return {
    /** Émet un code pour cette personne ; seule son empreinte est gardée. */
    async issue(email, { clientId, redirectUri, codeChallenge, resource }, now = new Date()) {
      const code = `mbc_${randomBytes(32).toString('base64url')}`;
      await codes().insertOne({
        codeHash: sha256(code),
        ...ownerFields(email),
        clientId,
        redirectUri,
        codeChallenge,
        resource: resource || '',
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      });
      return code;
    },

    /**
     * Consomme un code : le premier qui le présente l'emporte, même si la
     * suite échoue (PKCE faux…) — un code ne se rejoue jamais.
     */
    async consume(code, now = new Date()) {
      if (typeof code !== 'string' || !/^mbc_[A-Za-z0-9_-]{43}$/.test(code)) return null;
      const codeHash = sha256(code);
      const doc = await codes().findOne({ codeHash });
      if (!doc) return null;
      const res = await codes().deleteOne({ codeHash });
      if ((res?.deletedCount || 0) !== 1) return null;
      if (new Date(doc.expiresAt).getTime() <= now.getTime()) return null;
      return doc;
    },
  };
}
