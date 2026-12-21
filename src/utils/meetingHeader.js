/**
 * Ce que dit l'en-tête d'une réunion ouverte (MeetingHeader) sous son titre :
 * sa durée, et ses participants quand on les connaît.
 */
import { REMOTE_SPEAKER_LABEL, effectiveSpeakerLabels } from './transcriptAttribution.js';
import { fill } from './i18nFormat.js';

/**
 * Durée lisible : « 42 min », « 1 h 05 ». Arrondie à la minute, au moins
 * une ; '' si la durée est inconnue (réunion jamais chronométrée).
 * @param {number|null|undefined} seconds - `meetingDuration` de l'historique
 * @param {{minutes: string, hours: string}} texts - uiText.meetingHead
 */
export function meetingDurationLabel(seconds, texts) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return '';
  const total = Math.max(1, Math.round(s / 60));
  if (total < 60) return fill(texts.minutes, { m: total });
  const h = Math.floor(total / 60);
  return fill(texts.hours, { h, mm: String(total % 60).padStart(2, '0') });
}

/**
 * Les participants qu'on peut nommer : l'utilisateur et les voix de la visio
 * qu'il a nommées dans la transcription (utils/transcriptSpeakers.js), dans
 * l'ordre où ils parlent.
 *
 * Vide tant qu'aucune voix distante n'a de nom : une réunion sur place n'a
 * qu'une source, le micro, et l'écrire « avec Camille » laisserait croire
 * que Camille était seule. « Visio » (voix pas encore nommées) ne compte pas.
 * @param {Array} history - transcriptionHistory
 * @param {string|null|undefined} selfName - userInfo.name
 * @returns {string[]}
 */
export function meetingParticipants(history, selfName) {
  const names = [];
  for (const label of effectiveSpeakerLabels(history, selfName)) {
    if (label && label !== REMOTE_SPEAKER_LABEL && !names.includes(label)) names.push(label);
  }
  return names.length > 1 ? names : [];
}
