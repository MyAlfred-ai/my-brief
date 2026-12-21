/**
 * Jetons d'accès MCP — la preuve qu'un client MCP (MIA, Claude, ChatGPT…)
 * présente pour lire les réunions d'UNE personne.
 *
 * ── Pourquoi des jetons personnels, et pas une clé d'application ────────────
 * Les réunions sont privées à leur auteur (lib/ownerScope.js). Une clé
 * d'application qui dirait à chaque appel « je lis pour Untel » lirait, le jour
 * où elle fuit, les réunions de TOUT le monde. Un jeton personnel ne lit que
 * celles de la personne qui l'a créé, et c'est elle qui décide de le donner à
 * un assistant. Choix produit du 2026-12-17 ; la délégation reste possible plus
 * tard, comme un type de jeton de plus.
 *
 * ── Ce qui est gardé ────────────────────────────────────────────────────────
 * Le jeton n'est montré qu'UNE fois, à sa création. La base n'en garde que
 * l'empreinte SHA-256 (même parti que les sessions, lib/auth/sessions.js) et un
 * aperçu (`mbf_AbCd…wxyz`) pour qu'on reconnaisse lequel révoquer. Une base
 * copiée ne donne donc aucun accès. Pas de sel : 32 octets aléatoires ne se
 * devinent pas, et l'empreinte doit se retrouver par index à chaque appel.
 *
 * Un jeton appartient à son auteur (`ownerFields`) : la collection est dans
 * OWNED_COLLECTIONS, une suppression de compte l'emporte. Un compte désactivé
 * garde ses jetons en base, mais la route MCP les refuse (routes/mcp.js).
 *
 * ── Les accès donnés par OAuth ──────────────────────────────────────────────
 * Un assistant relié par OAuth (lib/mcp/oauth.js) reçoit un document de la
 * MÊME collection, `kind: 'oauth'` : il se liste, se révoque et s'éteint avec
 * le compte exactement comme un jeton personnel. Il porte deux empreintes :
 * celle du jeton d'accès (`tokenHash`, une heure — `accessExpiresAt`) et celle
 * du jeton de rafraîchissement (`refreshHash`), remplacées ensemble à chaque
 * rafraîchissement. `expiresAt` reste la durée de vie fixée par
 * l'administration, comptée depuis le consentement : au-delà, la personne
 * autorise de nouveau. Un assistant n'a qu'un accès par personne : le relier
 * une seconde fois remplace le premier.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ownerFields, ownerFilter } from '../ownerScope.js';
import { ACCESS_TTL_SEC } from './oauth.js';

export const MCP_TOKENS_COLLECTION = 'mcpTokens';

/** Préfixe reconnaissable : un jeton collé au mauvais endroit se repère. */
export const MCP_TOKEN_PREFIX = 'mbf_';

/** Au-delà, ce ne sont plus des assistants mais un oubli de révoquer. */
export const MCP_TOKENS_PER_USER = 10;

/** Nom donné au jeton (« MIA », « Claude Desktop ») — de quoi le reconnaître. */
export const MCP_TOKEN_NAME_MAX = 60;

/**
 * Accès OAuth gardés par personne (un par assistant relié). Au-delà, le moins
 * récemment utilisé est retiré : on ne refuse pas une autorisation que la
 * personne vient de donner.
 */
export const MCP_OAUTH_GRANTS_PER_USER = 20;

/** Préfixe du jeton de rafraîchissement : ne s'utilise jamais sur /api/mcp. */
export const MCP_REFRESH_PREFIX = 'mbr_';

const REFRESH_RE = /^mbr_[A-Za-z0-9_-]{43}$/;
const PERSONAL = { kind: { $ne: 'oauth' } };

/**
 * `lastUsedAt` n'est réécrit qu'au-delà de cet écart : un assistant enchaîne
 * les appels, une écriture par appel ne dirait rien de plus à l'écran.
 */
const TOUCH_INTERVAL_MS = 60_000;

/** Nom du client tel que l'annonce `initialize` (`clientInfo.name`), borné. */
const CLIENT_NAME_MAX = 80;

/** 32 octets en base64url : 43 caractères. */
const TOKEN_RE = /^mbf_[A-Za-z0-9_-]{43}$/;

/** @param {string} token */
export function hashMcpToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Vrai si la valeur A LA FORME d'un jeton MCP. Ne dit rien de sa validité :
 * c'est ce qui évite de hacher puis chercher n'importe quoi.
 * @param {unknown} value
 */
export function looksLikeMcpToken(value) {
  return typeof value === 'string' && TOKEN_RE.test(value);
}

/** `mbf_AbCd…wxyz` : assez pour reconnaître un jeton, rien pour s'en servir. */
function previewOf(token) {
  return `${token.slice(0, MCP_TOKEN_PREFIX.length + 4)}…${token.slice(-4)}`;
}

/** Nom nettoyé : une ligne, bornée ; vide → « Jeton MCP ». */
export function normalizeTokenName(value) {
  const name = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MCP_TOKEN_NAME_MAX);
  return name || 'Jeton MCP';
}

/** Ce que l'écran montre d'un jeton — jamais l'empreinte. */
function toPublic(doc, { withOwner = false } = {}) {
  const oauth = doc.kind === 'oauth';
  return {
    id: doc.id,
    kind: oauth ? 'oauth' : 'personal',
    name: doc.name,
    // Le jeton d'accès d'un assistant change toutes les heures : son aperçu
    // ne dirait rien. On montre où il rend la main.
    preview: oauth ? null : doc.preview,
    ...(oauth ? { redirectHost: doc.redirectHost || '' } : {}),
    createdAt: doc.createdAt || null,
    expiresAt: doc.expiresAt || null,
    lastUsedAt: doc.lastUsedAt || null,
    lastClient: doc.lastClient || null,
    ...(withOwner ? { email: doc.email } : {}),
  };
}

/** Expiré ? Un jeton sans date d'expiration ne l'est jamais. */
export function isExpired(doc, now = new Date()) {
  if (!doc?.expiresAt) return false;
  const at = new Date(doc.expiresAt).getTime();
  return Number.isNaN(at) || at <= now.getTime();
}

function newSecret(prefix) {
  return `${prefix}${randomBytes(32).toString('base64url')}`;
}

function hostOf(uri) {
  try {
    const url = new URL(uri);
    return url.host || `${url.protocol}//`;
  } catch {
    return '';
  }
}

/**
 * Nouvelle paire de jetons pour un accès OAuth, posée sur `doc` (empreintes
 * seules). Le jeton d'accès ne survit jamais à l'accès lui-même.
 */
function rotate(doc, now) {
  const accessToken = newSecret(MCP_TOKEN_PREFIX);
  const refreshToken = newSecret(MCP_REFRESH_PREFIX);
  let accessMs = ACCESS_TTL_SEC * 1000;
  if (doc.expiresAt) {
    accessMs = Math.min(accessMs, new Date(doc.expiresAt).getTime() - now.getTime());
  }
  accessMs = Math.max(1000, accessMs);
  doc.tokenHash = hashMcpToken(accessToken);
  doc.refreshHash = hashMcpToken(refreshToken);
  doc.preview = null;
  doc.accessExpiresAt = new Date(now.getTime() + accessMs).toISOString();
  return { accessToken, refreshToken, expiresIn: Math.floor(accessMs / 1000) };
}

/** @param {object} db */
export function createMcpTokensRepo(db) {
  const tokens = () => db.collection(MCP_TOKENS_COLLECTION);
  const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

  return {
    /** Jetons d'un compte, du plus récent au plus ancien. */
    async listFor(email) {
      const docs = await tokens().find(ownerFilter(email)).toArray();
      return docs.sort(byNewest).map((doc) => toPublic(doc));
    },

    /** Tous les jetons de l'installation — Administration → Serveur MCP. */
    async listAll() {
      const docs = await tokens().find({}).toArray();
      return docs.sort(byNewest).map((doc) => toPublic(doc, { withOwner: true }));
    },

    /** Jetons PERSONNELS d'un compte — ceux que plafonne MCP_TOKENS_PER_USER. */
    async countFor(email) {
      return tokens().countDocuments(ownerFilter(email, PERSONAL));
    },

    /**
     * Crée un jeton. Le jeton en clair n'existe que dans la valeur rendue.
     * @param {string} email
     * @param {{name?: string, lifetimeDays?: number, now?: Date}} [options] -
     *   `lifetimeDays` 0 = sans expiration
     * @returns {Promise<{token: string, item: object}>}
     */
    async create(email, { name, lifetimeDays = 0, now = new Date() } = {}) {
      const token = newSecret(MCP_TOKEN_PREFIX);
      const expiresAt =
        lifetimeDays > 0
          ? new Date(now.getTime() + lifetimeDays * 24 * 60 * 60 * 1000).toISOString()
          : null;
      const doc = {
        id: randomUUID(),
        ...ownerFields(email),
        name: normalizeTokenName(name),
        tokenHash: hashMcpToken(token),
        preview: previewOf(token),
        createdAt: now.toISOString(),
        expiresAt,
        lastUsedAt: null,
        lastClient: null,
      };
      await tokens().insertOne(doc);
      return { token, item: toPublic(doc) };
    },

    /** Révocation par son auteur. Faux si le jeton n'est pas à lui. */
    async removeFor(email, id) {
      const res = await tokens().deleteOne(ownerFilter(email, { id }));
      return (res?.deletedCount || 0) > 0;
    },

    /** Révocation par un administrateur — n'importe quel jeton. */
    async remove(id) {
      const doc = await tokens().findOne({ id });
      if (!doc) return null;
      await tokens().deleteOne({ id });
      return toPublic(doc, { withOwner: true });
    },

    /**
     * Le document d'un jeton présenté, s'il existe et n'a pas expiré. La
     * forme est vérifiée d'abord : rien d'autre n'est haché ni cherché.
     * @param {unknown} token
     * @returns {Promise<object|null>}
     */
    async resolve(token, now = new Date()) {
      if (!looksLikeMcpToken(token)) return null;
      const doc = await tokens().findOne({ tokenHash: hashMcpToken(token) });
      if (!doc || isExpired(doc, now)) return null;
      if (doc.kind === 'oauth' && isExpired({ expiresAt: doc.accessExpiresAt }, now)) return null;
      return doc;
    },

    /**
     * Accès donné à un assistant au terme du consentement OAuth. Remplace
     * celui que cet assistant avait déjà pour cette personne.
     * @returns {Promise<{accessToken: string, refreshToken: string, expiresIn: number, item: object}>}
     */
    async createGrant(
      email,
      { clientId, clientName, redirectUri, resource = '', lifetimeDays = 0, now = new Date() },
    ) {
      await tokens().deleteMany(ownerFilter(email, { kind: 'oauth', clientId }));
      const expiresAt =
        lifetimeDays > 0
          ? new Date(now.getTime() + lifetimeDays * 24 * 60 * 60 * 1000).toISOString()
          : null;
      const doc = {
        id: randomUUID(),
        ...ownerFields(email),
        kind: 'oauth',
        name: normalizeTokenName(clientName),
        clientId,
        redirectHost: hostOf(redirectUri),
        resource,
        createdAt: now.toISOString(),
        expiresAt,
        lastUsedAt: null,
        lastClient: null,
      };
      const secrets = rotate(doc, now);
      await tokens().insertOne(doc);
      await this.trimGrants(email);
      return { ...secrets, item: toPublic(doc) };
    },

    /**
     * Jeton de rafraîchissement → nouvelle paire ; l'ancienne ne vaut plus
     * rien. Null si le jeton est inconnu, d'un autre client ou expiré.
     */
    async refreshGrant(refreshToken, { clientId, now = new Date() }) {
      if (typeof refreshToken !== 'string' || !REFRESH_RE.test(refreshToken)) return null;
      const refreshHash = hashMcpToken(refreshToken);
      const doc = await tokens().findOne({ refreshHash, kind: 'oauth' });
      if (!doc || doc.clientId !== clientId) return null;
      if (isExpired(doc, now)) {
        await tokens().deleteOne({ id: doc.id });
        return null;
      }
      const next = { ...doc };
      const secrets = rotate(next, now);
      // Le filtre porte l'ancienne empreinte : de deux rafraîchissements
      // simultanés, un seul l'emporte.
      const res = await tokens().updateOne(
        { id: doc.id, refreshHash },
        {
          $set: {
            tokenHash: next.tokenHash,
            refreshHash: next.refreshHash,
            accessExpiresAt: next.accessExpiresAt,
          },
        },
      );
      if ((res?.modifiedCount || 0) !== 1) return null;
      return { ...secrets, doc: next };
    },

    /** Garde au plus MCP_OAUTH_GRANTS_PER_USER accès OAuth, les plus récents. */
    async trimGrants(email) {
      const grants = await tokens()
        .find(ownerFilter(email, { kind: 'oauth' }))
        .toArray();
      if (grants.length <= MCP_OAUTH_GRANTS_PER_USER) return;
      const recent = (d) => String(d.lastUsedAt || d.createdAt || '');
      grants.sort((a, b) => recent(b).localeCompare(recent(a)));
      for (const old of grants.slice(MCP_OAUTH_GRANTS_PER_USER)) {
        await tokens().deleteOne({ id: old.id });
      }
    },

    /**
     * Note l'usage : date, et nom du client quand `initialize` l'annonce.
     * Écrit au plus une fois par minute, sauf changement de client.
     */
    async touch(doc, { client = '', now = new Date() } = {}) {
      const clientName = String(client || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CLIENT_NAME_MAX);
      const last = doc.lastUsedAt ? new Date(doc.lastUsedAt).getTime() : 0;
      const fresh = now.getTime() - last < TOUCH_INTERVAL_MS;
      if (fresh && (!clientName || clientName === doc.lastClient)) return;
      await tokens().updateOne(
        { id: doc.id },
        {
          $set: {
            lastUsedAt: now.toISOString(),
            ...(clientName ? { lastClient: clientName } : {}),
          },
        },
      );
    },
  };
}
