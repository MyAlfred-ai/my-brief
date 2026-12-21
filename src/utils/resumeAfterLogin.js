/**
 * Reprendre une page après la connexion SSO du plugin Traefik.
 *
 * Ce SSO n'a qu'un déclencheur, `/login`, et ramène toujours à `/login`, que
 * main.js réécrit en `/` : la page d'où l'on venait est perdue. Pour l'écran
 * qui autorise un assistant MCP (components/mcp/McpAuthorizePage.svelte),
 * c'est toute la demande de l'assistant qui l'était — il fallait la relancer.
 *
 * La page note donc son adresse avant de partir, et main.js la reprend au
 * retour. Bornée dans le temps (une connexion abandonnée ne ressurgit pas le
 * lendemain) et passée par safeNext : c'est une navigation, elle ne quitte
 * jamais le site.
 */
import { DEFAULT_NEXT, safeNext } from './safeNext.js';

const KEY = 'mybrief_resume_after_login';
const MAX_AGE_MS = 10 * 60 * 1000;

/** @param {string} path - chemin de ce site, avec sa requête */
export function rememberResume(path, storage = globalThis.sessionStorage, now = Date.now()) {
  try {
    storage?.setItem(KEY, JSON.stringify({ path, at: now }));
  } catch (_) {
    /* stockage refusé : la demande sera à relancer, rien de pire */
  }
}

/**
 * Le chemin noté, s'il est frais et sûr — et l'efface dans tous les cas.
 * @returns {string} '' s'il n'y a rien à reprendre
 */
export function takeResume(storage = globalThis.sessionStorage, now = Date.now()) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return '';
    storage.removeItem(KEY);
    const { path, at } = JSON.parse(raw);
    if (typeof at !== 'number' || now - at > MAX_AGE_MS || now < at) return '';
    const safe = safeNext(path);
    return safe === DEFAULT_NEXT ? '' : safe;
  } catch (_) {
    return '';
  }
}
