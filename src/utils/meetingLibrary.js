/**
 * « Mes réunions » — ce que la liste de la colonne calcule sur les réunions
 * déjà chargées : l'état d'une réunion, les filtres (texte, tag) et leurs
 * compteurs.
 *
 * Fonctions pures, testées à part : la liste (SidebarMeetings.svelte) ne fait
 * que les relier aux stores. La recherche dans la transcription et le compte
 * rendu, elle, vient du serveur (GET /history/search) et arrive ici sous la
 * forme d'une table meetingId → extrait (`contentHits`).
 *
 * IDENTITÉ : une réunion se désigne par son meetingId (stores/history.js →
 * meetingIdOf), jamais par sa position dans la liste filtrée.
 */
import { meetingIdOf } from '../stores/history.js';
import { UNTAGGED } from '../stores/historyTagFilter.js';
import { historyItemDate } from './historyTitle.js';

/** @typedef {'draft'|'ready'|'sent'} MeetingState */

/**
 * Où en est une réunion :
 *   - `draft` : aucun compte rendu (réunion enregistrée, à rédiger) ;
 *   - `ready` : un compte rendu, ni envoyé par mail ni rangé ;
 *   - `sent`  : envoyé par mail ou rangé dans le stockage.
 * La liste allégée garde les MÉTADONNÉES des versions (LIST_PROJECTION, côté
 * serveur) : leur nombre suffit à dire qu'un compte rendu existe.
 * @param {object} item
 * @returns {MeetingState}
 */
export function meetingState(item) {
  if (item?.delivery?.email || item?.delivery?.storage) return 'sent';
  return Array.isArray(item?.versions) && item.versions.length > 0 ? 'ready' : 'draft';
}

/** Minuscules, sans accents : « Réunion » et « reunion » se trouvent l'un l'autre. */
export const foldText = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/**
 * Le tag actif, ou '' : un tagId disparu du catalogue (supprimé depuis un autre
 * onglet, filtre resté en localStorage) vaut « tous » — sinon la liste
 * resterait vide sans que rien à l'écran ne dise pourquoi.
 * @param {string} tag @param {Map<string, object>} tagsById
 */
export const activeTagOf = (tag, tagsById) =>
  tag === UNTAGGED || (tag && tagsById.has(tag)) ? tag : '';

/**
 * Une réunion répond-elle à la recherche ? Son titre, le nom de son tag, ou —
 * réponse du serveur — ce qui y a été dit ou écrit.
 * @param {object} item
 * @param {string} needle - déjà passée par foldText
 * @param {Map<string, object>} tagsById
 * @param {Map<string, object>} contentHits
 */
function answersQuery(item, needle, tagsById, contentHits) {
  if (!needle) return true;
  if (foldText(item.title).includes(needle)) return true;
  const tag = item.tagId && tagsById.get(item.tagId);
  if (tag && foldText(tag.label).includes(needle)) return true;
  return contentHits.has(meetingIdOf(item));
}

/**
 * @param {object[]} items - $historyItems
 * @param {{query?: string, tag?: string, tagsById: Map<string, object>,
 *   contentHits?: Map<string, object>}} filters
 * @returns {object[]}
 */
export function filterMeetings(items, { query = '', tag = '', tagsById, contentHits }) {
  const needle = foldText(query.trim());
  const hits = contentHits || new Map();
  const active = activeTagOf(tag, tagsById);
  return (items || []).filter((item) => {
    if (!answersQuery(item, needle, tagsById, hits)) return false;
    return active === UNTAGGED ? !item.tagId : !active || item.tagId === active;
  });
}

/**
 * Combien de réunions chaque entrée du menu des tags laisserait à l'écran,
 * sous la recherche en cours : « Tous les tags » (`all`), chaque tag, « Sans
 * tag ».
 * @param {object[]} items
 * @param {object} filters - mêmes champs que filterMeetings
 */
export function libraryCounts(items, filters) {
  const all = filterMeetings(items, { ...filters, tag: '' });
  const tags = new Map();
  let untagged = 0;
  for (const item of all) {
    if (item.tagId) tags.set(item.tagId, (tags.get(item.tagId) || 0) + 1);
    else untagged += 1;
  }
  return { all: all.length, tags, untagged };
}

/**
 * Les morceaux d'un extrait renvoyé par le serveur, l'occurrence à part : la
 * page la surligne sans HTML ({@html} interdit sur du texte de réunion).
 * @param {{text: string, start: number, length: number}} excerpt
 * @returns {{before: string, match: string, after: string}}
 */
export function excerptParts(excerpt) {
  const text = String(excerpt?.text || '');
  const start = Math.max(0, Math.min(text.length, Number(excerpt?.start) || 0));
  const end = Math.min(text.length, start + Math.max(0, Number(excerpt?.length) || 0));
  return { before: text.slice(0, start), match: text.slice(start, end), after: text.slice(end) };
}

// ── Une ligne de la liste ───────────────────────────────────────────────────

const LOCALES = { fr: 'fr-FR', en: 'en-GB' };
/** Groupes d'UN jour (utils/historyGroups.js) : leur intertitre dit lequel. */
const ONE_DAY_GROUPS = new Set(['today', 'yesterday']);

const hourOf = (date, lang) =>
  new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.fr, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);

/**
 * La marge d'une ligne — QUAND : l'heure sous « Aujourd'hui » et « Hier », le
 * jour ensuite. Jamais l'année : passé quinze jours, le groupe est un mois et
 * la porte (« novembre 2025 »).
 * @param {object} item
 * @param {string} groupKey - clé rendue par historyGroupKey
 * @param {string} lang - 'fr' | 'en'
 */
export function meetingWhen(item, groupKey, lang) {
  const date = historyItemDate(item);
  if (!date) return item?.date || '';
  if (ONE_DAY_GROUPS.has(groupKey)) return hourOf(date, lang);
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.fr, {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

/**
 * La ligne de détail, en gris sous le titre : le tag, la durée. Une réunion
 * SANS TITRE y gagne son heure quand la marge ne donne que le jour — deux
 * « Réunion sans titre » du même jour resteraient indiscernables.
 * @param {object} item
 * @param {{tag: object|null, groupKey: string, lang: string, duration: string}} context
 *   `duration` : déjà lisible (utils/meetingHeader.js → meetingDurationLabel)
 */
export function meetingMeta(item, { tag, groupKey, lang, duration }) {
  const date = historyItemDate(item);
  const hour = item?.untitled && date && !ONE_DAY_GROUPS.has(groupKey) ? hourOf(date, lang) : '';
  return [hour, tag?.label, duration].filter(Boolean).join(' · ');
}
