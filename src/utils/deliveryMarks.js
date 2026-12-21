/**
 * Témoins d'envoi d'une réunion, mis en phrases — ce que disent l'enveloppe et
 * le dossier cochés d'une ligne de l'historique (components/DeliveryMarks.svelte),
 * leur bulle au survol et le haut du menu ⋯ (Sidebar).
 *
 * Module PUR : ni store, ni réseau. Le champ `delivery` vient du serveur
 * (services/api/lib/actions/delivery.js), qui ne l'écrit qu'après un envoi ou
 * un dépôt RÉUSSI du résumé.
 *
 * Le tag d'une marque est celui dont la règle a servi, relu au catalogue : un
 * tag supprimé depuis rend la marque grise et ne se nomme plus — on ne
 * colorerait pas d'après un tag que l'utilisateur ne voit plus nulle part.
 */
import { fill } from './i18nFormat.js';
import { sentTo } from './postActions.js';

/** Ordre d'affichage : celui des gestes, le mail puis le dépôt. */
const CHANNELS = ['email', 'storage'];

const LOCALES = { fr: 'fr-FR', en: 'en-GB' };

/** `{date, time}` en heure locale, ou null pour une date illisible. */
function when(at, lang) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  const locale = LOCALES[lang] || LOCALES.fr;
  return {
    date: date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' }),
    time: date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
  };
}

/** « Clients/Acme » + « Projets » → « Clients › Acme (Projets) ». */
function folderLabel({ folder, driveName }, texts) {
  const path = String(folder || '')
    .split('/')
    .filter(Boolean)
    .join(' › ');
  if (path && driveName) return `${path} (${driveName})`;
  return path || driveName || texts.defaultFolder;
}

function emailDetail(entry, tag, texts) {
  if (entry.degraded) return texts.emailDegraded;
  const who = sentTo(entry.to, '');
  if (tag) return fill(texts.emailToTag, { who, tag: tag.label });
  // Parti par la liste d'un tag supprimé depuis : on ne sait plus le nommer.
  if (entry.tagId) return fill(texts.emailTo, { who });
  return fill(texts.emailToUsual, { who });
}

function storageDetail(entry, tag, texts) {
  const folder = folderLabel(entry, texts);
  return tag
    ? fill(texts.storageInTag, { folder, tag: tag.label })
    : fill(texts.storageIn, { folder });
}

/**
 * @param {{email?: object, storage?: object}|null|undefined} delivery
 * @param {{tagsById: Map<string, {id: string, label: string, color?: string}>,
 *   texts: Record<string, string>, lang: string}} ctx - `texts` :
 *   `uiText.sidebar.delivery`
 * @returns {Array<{channel: 'email'|'storage', tag: object|null, label: string,
 *   title: string, detail: string}>} `tag` nul = règle habituelle (marque grise)
 */
export function deliveryMarks(delivery, { tagsById, texts, lang }) {
  if (!delivery) return [];
  return CHANNELS.filter((channel) => delivery[channel]).map((channel) => {
    const entry = delivery[channel];
    const tag = (entry.tagId && tagsById?.get(entry.tagId)) || null;
    const label = channel === 'email' ? texts.emailSent : texts.stored;
    const moment = when(entry.at, lang);
    const title = moment
      ? fill(channel === 'email' ? texts.emailTitle : texts.storageTitle, moment)
      : label;
    const detail =
      channel === 'email' ? emailDetail(entry, tag, texts) : storageDetail(entry, tag, texts);
    return { channel, tag, label, title, detail };
  });
}
