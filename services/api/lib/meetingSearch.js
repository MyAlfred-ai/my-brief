/**
 * Recherche dans le CONTENU des réunions — « Mes réunions » (GET /history/search).
 *
 * Le titre et le tag se cherchent côté client, dans la liste déjà chargée :
 * c'est instantané. La transcription et le compte rendu, eux, ne voyagent pas
 * avec la liste (100 Ko l'heure de réunion, cf. LIST_PROJECTION) : ils se
 * cherchent ici, et seul un extrait revient.
 *
 * Pourquoi une expression régulière plutôt qu'un index texte Mongo : l'index
 * texte coupe en mots et racinise (« budget » ne trouve pas « budgétaire »,
 * une sous-chaîne de nom propre ne trouve rien), et il faudrait le créer sur
 * les bases de production. Le volume d'un compte (quelques centaines de
 * réunions) se parcourt sans index ; la recherche part après une pause de
 * frappe, pas à chaque touche.
 *
 * Insensible aux accents : « reunion » trouve « réunion », et l'inverse. La
 * requête est débarrassée de ses accents, puis chaque voyelle (et c, n, y)
 * devient une classe qui accepte ses variantes accentuées.
 */
import { escapeRegExp } from './text.js';

export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_CHARS = 100;
/** Au-delà, la liste à l'écran n'est plus lisible : on resserre la requête. */
export const SEARCH_LIMIT = 100;

const EXCERPT_BEFORE = 50;
const EXCERPT_AFTER = 90;

const VARIANTS = {
  a: 'aàâäáãå',
  c: 'cç',
  e: 'eéèêë',
  i: 'iîïíì',
  n: 'nñ',
  o: 'oôöóòõ',
  u: 'uùûüú',
  y: 'yÿý',
};

/** La requête, sans ses accents. */
const bare = (value) => String(value).normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Source d'expression régulière (à compiler avec le drapeau `i`) qui trouve
 * `query` quels que soient ses accents. Les métacaractères sont neutralisés
 * AVANT que les classes ne soient posées : ni la requête ni les classes ne
 * peuvent devenir des opérateurs.
 * @param {string} query
 * @returns {string}
 */
export function foldedPattern(query) {
  return [...bare(query.toLowerCase())]
    .map((ch) => (VARIANTS[ch] ? `[${VARIANTS[ch]}]` : escapeRegExp(ch)))
    .join('');
}

/** Le texte lisible d'un compte rendu HTML : balises retirées, entités courantes rendues. */
export function textOfHtml(html) {
  return String(html || '')
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/div)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

/**
 * L'extrait autour de la première occurrence : la ligne qui la porte,
 * recadrée. `start` / `length` situent l'occurrence DANS l'extrait — le client
 * la surligne sans refaire la recherche (il ne connaît pas les classes
 * d'accents).
 * @param {string} text
 * @param {RegExp} re - compilée depuis foldedPattern, sans drapeau `g`
 * @returns {{text: string, start: number, length: number}|null}
 */
export function excerptAround(text, re) {
  const source = String(text || '');
  const found = re.exec(source);
  if (!found) return null;
  return excerptAt(source, found);
}

/**
 * Les extraits de TOUTES les occurrences, dans l'ordre du texte, au plus
 * `max` — un par ligne : deux occurrences sur la même réplique donneraient
 * deux fois le même extrait. Le serveur MCP (lib/mcp/tools.js) en a besoin :
 * un assistant qui cherche « budget » veut voir chaque endroit où il en est
 * question, pas seulement le premier.
 * @param {string} text
 * @param {string} pattern - source compilée par foldedPattern
 * @param {number} max
 * @returns {Array<{text: string, start: number, length: number}>}
 */
export function excerptsAll(text, pattern, max) {
  const source = String(text || '');
  const re = new RegExp(pattern, 'gi');
  const out = [];
  let lastLine = -1;
  let found;
  while (out.length < max && (found = re.exec(source))) {
    if (!found[0]) {
      re.lastIndex += 1;
      continue;
    }
    const lineStart = source.lastIndexOf('\n', found.index) + 1;
    if (lineStart !== lastLine) out.push(excerptAt(source, found));
    lastLine = lineStart;
  }
  return out;
}

/** L'extrait d'une occurrence trouvée (`found`, résultat d'un `exec`). */
function excerptAt(source, found) {
  // La ligne de la transcription (« Alice : … ») : un extrait ne déborde pas
  // sur la réplique d'à côté.
  const lineStart = source.lastIndexOf('\n', found.index) + 1;
  const nextBreak = source.indexOf('\n', found.index);
  const lineEnd = nextBreak === -1 ? source.length : nextBreak;
  const from = Math.max(lineStart, found.index - EXCERPT_BEFORE);
  const to = Math.min(lineEnd, found.index + found[0].length + EXCERPT_AFTER);
  const head = from > lineStart ? '…' : '';
  const tail = to < lineEnd ? '…' : '';
  const raw = source.slice(from, to);
  const lead = raw.length - raw.trimStart().length;
  const body = raw.trim().replace(/\s+/g, ' ');
  // Les blancs repliés AVANT l'occurrence décalent sa position dans l'extrait.
  const before = source.slice(from + lead, found.index).replace(/\s+/g, ' ').length;
  return {
    text: `${head}${body}${tail}`,
    start: head.length + before,
    length: found[0].replace(/\s+/g, ' ').length,
  };
}

/**
 * Le résultat d'une réunion : l'extrait de la transcription d'abord (c'est là
 * qu'on cherche « ce qui a été dit »), sinon celui du compte rendu.
 * @param {{meetingId: string, transcription?: string, resume?: string}} doc
 * @param {RegExp} re
 */
export function searchHit(doc, re) {
  const said = excerptAround(doc.transcription, re);
  if (said) return { meetingId: doc.meetingId, source: 'transcription', excerpt: said };
  const written = excerptAround(textOfHtml(doc.resume), re);
  if (written) return { meetingId: doc.meetingId, source: 'summary', excerpt: written };
  return null;
}
