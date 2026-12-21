/**
 * Client des routes du serveur MCP — les jetons que chacun donne à ses
 * assistants (MIA, Claude, ChatGPT…), et leur administration. Transport et
 * contrat { ok, status, data } : services/apiClient.js ; slugs d'erreur
 * stables traduits par l'UI.
 *
 * Le serveur MCP lui-même (`POST /api/mcp`) n'est jamais appelé d'ici : c'est
 * l'adresse que l'on donne à l'assistant (`mcpEndpoint`).
 */
import { get, post } from './apiClient.js';
import { apiOrigin } from '../config/constants.js';

/** Chemin du serveur MCP — le même que services/api/routes/mcp.js (MCP_PATH). */
export const MCP_PATH = '/api/mcp';

/**
 * L'adresse à coller dans un client MCP : l'origine de l'API (VITE_API_BASE_URL
 * en mode bundle embarqué), à défaut celle du site ouvert — même règle que
 * platform/auth.js.
 * @param {{origin?: string}} [loc]
 * @param {string} [origin] - origine de l'API ; vide : celle de `loc`
 */
export function mcpEndpoint(
  loc = typeof window !== 'undefined' ? window.location : {},
  origin = apiOrigin,
) {
  return `${origin || loc.origin || ''}${MCP_PATH}`;
}

// ── Réglages → Accès MCP ────────────────────────────────────────────────────

/** Le service est-il ouvert, ce qu'il expose, mes jetons. */
export const fetchMcpTokens = () => get('/mcp/tokens');

/**
 * Crée un jeton. La réponse porte `token` EN CLAIR — la seule fois.
 * @param {string} name
 */
export const createMcpToken = (name) => post('/mcp/tokens/create', { name: String(name || '') });

/** @param {string} id */
export const deleteMcpToken = (id) => post('/mcp/tokens/delete', { id });

// ── Administration → Serveur MCP ────────────────────────────────────────────

export const fetchMcpAdminSettings = () => get('/admin/settings/mcp');

/**
 * Champ ABSENT = inchangé.
 * @param {{enabled?: boolean, transcripts?: boolean, summaries?: boolean, tokenLifetimeDays?: number}} patch
 */
export const saveMcpAdminSettings = (patch) => post('/admin/settings/mcp', patch);

/** Révoque le jeton de n'importe qui. @param {string} id */
export const deleteMcpTokenAsAdmin = (id) => post('/admin/mcp/tokens/delete', { id });

// ── Connexion OAuth d'un assistant (components/mcp/McpAuthorizePage.svelte) ──

/**
 * Page où un assistant envoie la personne autoriser l'accès — le même chemin
 * que services/api/lib/mcp/oauth.js (MCP_AUTHORIZE_PAGE), publié comme
 * `authorization_endpoint`.
 */
export const MCP_AUTHORIZE_PAGE = '/mcp/authorize';

/** Paramètres d'une demande d'autorisation transmis à l'API — eux seuls. */
export const MCP_AUTHORIZE_PARAMS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'state',
  'code_challenge',
  'code_challenge_method',
  'resource',
  'scope',
];

/** La demande est-elle valable ? Qui la fait, pour quoi lire. */
export const fetchMcpAuthorization = (params) => post('/mcp-oauth/request', params);

/** @param {'allow'|'deny'} decision → `{ redirect }` : où rendre la main. */
export const answerMcpAuthorization = (params, decision) =>
  post('/mcp-oauth/approve', { ...params, decision });
