/**
 * Accès MCP, côté utilisateur — l'état de « Réglages → Accès MCP ».
 *
 * Deux lecteurs, d'où le store (même raison que stores/myBrain.js) :
 * SettingsPanel, qui n'affiche l'entrée que si l'administration a ouvert le
 * service, et la section elle-même (components/settings/McpSection.svelte).
 *
 * Le jeton en clair d'une création N'EST PAS gardé ici : il est rendu à
 * l'appelant, qui l'affiche une fois. Un store survit à la fermeture du
 * panneau ; un secret n'a pas à y traîner.
 *
 * Un store ne parle pas à l'utilisateur : `{ ok, error }` avec le slug du
 * serveur, l'appelant choisit le texte dans config/uiText.js.
 *
 * Purgé à la déconnexion (stores/auth.js) : la liste nomme les assistants du
 * compte précédent.
 */
import { writable } from 'svelte/store';
import {
  answerMcpAuthorization,
  createMcpToken,
  deleteMcpToken,
  fetchMcpAuthorization,
  fetchMcpTokens,
} from '../services/mcpApi.js';

const EMPTY = {
  /** Vrai dès que la route a répondu — même en échec. */
  loaded: false,
  /** L'administration a-t-elle ouvert le serveur MCP ? */
  enabled: false,
  transcripts: false,
  summaries: false,
  /** Durée de vie d'un jeton créé maintenant, en jours ; 0 = sans limite. */
  tokenLifetimeDays: 0,
  max: 10,
  tokens: [],
};

export const mcp = writable({ ...EMPTY });

function apply(data) {
  mcp.set({
    ...EMPTY,
    enabled: !!data?.enabled,
    transcripts: !!data?.transcripts,
    summaries: !!data?.summaries,
    tokenLifetimeDays: Number(data?.tokenLifetimeDays) || 0,
    max: Number(data?.max) || EMPTY.max,
    tokens: Array.isArray(data?.tokens) ? data.tokens : [],
    loaded: true,
  });
}

const failure = (res) => ({ ok: false, error: res.data?.error || 'network' });

/** Recharge depuis l'API. En échec, l'état précédent reste affiché. */
export async function refreshMcp() {
  const res = await fetchMcpTokens();
  if (!res.ok) {
    mcp.update((state) => ({ ...state, loaded: true }));
    return failure(res);
  }
  apply(res.data);
  return { ok: true };
}

/**
 * @param {string} name
 * @returns {Promise<{ok: true, token: string, item: object}|{ok: false, error: string}>}
 */
export async function createToken(name) {
  const res = await createMcpToken(name);
  if (!res.ok) return failure(res);
  apply(res.data);
  return { ok: true, token: res.data.token, item: res.data.item };
}

/** @param {string} id */
export async function revokeToken(id) {
  const res = await deleteMcpToken(id);
  if (!res.ok) {
    await refreshMcp();
    return failure(res);
  }
  apply(res.data);
  return { ok: true };
}

/**
 * Connexion OAuth d'un assistant : la demande telle que l'API la comprend.
 * En échec, `redirect` est l'adresse où rendre la main à l'assistant quand
 * elle est sûre (l'API ne la donne que dans ce cas).
 * @param {Record<string, string>} params
 * @returns {Promise<{ok: true, data: object}|{ok: false, error: string, redirect?: string}>}
 */
export async function loadAuthorization(params) {
  const res = await fetchMcpAuthorization(params);
  if (!res.ok) return { ...failure(res), redirect: res.data?.redirect || '' };
  return { ok: true, data: res.data };
}

/**
 * @param {Record<string, string>} params
 * @param {'allow'|'deny'} decision
 * @returns {Promise<{ok: true, redirect: string}|{ok: false, error: string, redirect?: string}>}
 */
export async function answerAuthorization(params, decision) {
  const res = await answerMcpAuthorization(params, decision);
  if (!res.ok) return { ...failure(res), redirect: res.data?.redirect || '' };
  return { ok: true, redirect: res.data.redirect };
}

export function resetMcp() {
  mcp.set({ ...EMPTY });
}
