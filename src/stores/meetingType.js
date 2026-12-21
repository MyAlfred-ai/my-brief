/**
 * « Quel type de réunion ? » — la question que pose startRecording (App.svelte)
 * une fois le micro ouvert, et à laquelle répond MeetingTypeModal.
 *
 * Une promesse, pas un simple état : startRecording ATTEND la réponse au milieu
 * de sa séquence (micro ouvert, partage d'écran pas encore demandé), puis
 * reprend là où il s'était arrêté.
 *
 * Réponses : `true` visio (ouvrir le partage d'écran), `false` présentiel
 * (micro seul), `null` annuler — ne pas démarrer : startRecording relâche le
 * micro et aucune réunion n'est inscrite.
 *
 * Le CONTEXTE dit ce que « Réunion avec visio » va ouvrir, pour que la fenêtre
 * l'annonce : la fenêtre de partage du navigateur (`share`), ou le périphérique
 * « son de l'ordinateur » choisi dans Firefox ou Safari (`device`, avec son
 * nom) — cf. lib/audio/systemAudio.js.
 */
import { writable } from 'svelte/store';

/** La question est à l'écran. */
export const meetingTypeAsked = writable(false);

/**
 * `share` : « En visio » déjà choisi à l'accueil — la fenêtre ne demande plus
 * que d'ouvrir le partage.
 * @type {import('svelte/store').Writable<{path: 'share'|'device', deviceLabel?: string, share?: boolean}>}
 */
export const meetingTypeContext = writable({ path: 'share' });

let answer = null;

/**
 * Réponse donnée D'AVANCE, à l'accueil (« Sur place » / « En visio »,
 * WelcomeScreen) : la question n'a plus à être posée — sauf pour ouvrir le
 * partage d'écran. getDisplayMedia exige un clic récent, et l'accès au micro
 * qui le précède peut avoir pris des secondes (autorisation) : la fenêtre
 * s'ouvre alors en version courte, « Partager la visio », dont le bouton
 * fournit ce clic. Le périphérique « son de l'ordinateur » (Firefox, Safari)
 * s'ouvre sans clic : la réponse vaut telle quelle.
 *
 * Datée : un démarrage qui échoue avant la question (quota, micro refusé) ne
 * doit pas laisser une réponse que le démarrage suivant — lancé d'ailleurs —
 * prendrait pour la sienne.
 */
const PRESET_TTL_MS = 60_000;
let preset = null;

/** @param {boolean} withVisio @param {number} [now] */
export function presetMeetingType(withVisio, now = Date.now()) {
  preset = { withVisio: withVisio === true, at: now };
}

/**
 * @param {{path: 'share'|'device', deviceLabel?: string}} [context]
 * @param {number} [now]
 * @returns {Promise<boolean | null>}
 */
export function askMeetingType(context = { path: 'share' }, now = Date.now()) {
  const chosen = preset && now - preset.at <= PRESET_TTL_MS ? preset.withVisio : null;
  preset = null;
  if (chosen === false || (chosen === true && context.path === 'device')) {
    return Promise.resolve(chosen);
  }
  meetingTypeContext.set(chosen === true ? { ...context, share: true } : context);
  return new Promise((resolve) => {
    answer = resolve;
    meetingTypeAsked.set(true);
  });
}

/** @param {boolean | null} withVisio - `null` : annuler le démarrage */
export function answerMeetingType(withVisio) {
  meetingTypeAsked.set(false);
  answer?.(withVisio);
  answer = null;
}
