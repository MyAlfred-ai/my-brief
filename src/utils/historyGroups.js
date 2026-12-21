/**
 * Groupes de l'historique de la sidebar : « Aujourd'hui », « Hier », « Cette
 * semaine », « Semaine dernière », puis un groupe par mois — « septembre
 * 2026 ».
 *
 * « Aujourd'hui » et « Hier » se lisent au CALENDRIER du lecteur, pas à 24 h
 * près : une réunion de 23 h, vue le lendemain à 9 h, est d'hier. Sept lignes
 * sous « Cette semaine » obligeaient à lire chaque date pour retrouver la
 * réunion du matin.
 *
 * Calculés ICI, dans la langue et le fuseau du lecteur. /history renvoie bien
 * un `weekLabel`, mais rédigé en français et dans le fuseau du serveur :
 * l'interface anglaise affichait « Cette semaine » et « septembre 2026 ». Les
 * bornes reprennent celles du serveur (services/api/routes/meetings.js) : des
 * jours glissants, pas des semaines calendaires.
 *
 * Le groupe porte une CLÉ stable, distincte de son libellé : l'état replié
 * d'un groupe, indexé sur la clé, survit au changement de langue.
 */
import { historyItemDate } from './historyTitle.js';

const DAY_MS = 86_400_000;
const LOCALES = { fr: 'fr-FR', en: 'en-GB' };

/**
 * @param {Object} item - item d'historique tel que renvoyé par /history
 * @param {Date} [now]
 * @returns {string} 'today' | 'yesterday' | 'this-week' | 'last-week' | 'AAAA-MM'
 */
export function historyGroupKey(item, now = new Date()) {
  const date = historyItemDate(item);
  // Sans date lisible : avec les réunions récentes, comme le repli d'avant.
  if (!date) return 'this-week';
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (date.getTime() >= midnight && date.getTime() < midnight + DAY_MS) return 'today';
  // Minuit d'hier par le calendrier : un jour de changement d'heure ne fait
  // pas 24 h.
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  if (date.getTime() >= before && date.getTime() < midnight) return 'yesterday';
  const diffDays = Math.floor((now.getTime() - date.getTime()) / DAY_MS);
  if (diffDays < 7) return 'this-week';
  if (diffDays < 14) return 'last-week';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * @param {string} key - clé rendue par historyGroupKey
 * @param {string} lang - 'fr' | 'en'
 * @param {{groupToday: string, groupYesterday: string, groupThisWeek: string, groupLastWeek: string}} texts - $uiText.sidebar
 * @returns {string}
 */
export function historyGroupLabel(key, lang, texts) {
  if (key === 'today') return texts.groupToday;
  if (key === 'yesterday') return texts.groupYesterday;
  if (key === 'this-week') return texts.groupThisWeek;
  if (key === 'last-week') return texts.groupLastWeek;
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.fr, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1));
}

/**
 * Regroupe dans l'ordre d'ARRIVÉE : /history trie déjà par date affichée, le
 * premier groupe rencontré est donc le plus récent.
 *
 * @param {Object[]} items
 * @param {string} lang
 * @param {{groupThisWeek: string, groupLastWeek: string}} texts
 * @param {Date} [now]
 * @returns {{key: string, label: string, meetings: Object[]}[]}
 */
export function groupHistory(items, lang, texts, now = new Date()) {
  const groups = new Map();
  for (const item of items) {
    const key = historyGroupKey(item, now);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].map(([key, meetings]) => ({
    key,
    label: historyGroupLabel(key, lang, texts),
    meetings,
  }));
}
