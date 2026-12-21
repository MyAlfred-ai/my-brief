/**
 * Réunion interrompue retrouvée au lancement (témoin de utils/liveSession.js) :
 * faut-il la proposer, et faut-il la reprendre D'OFFICE ?
 *
 * ── Proposée même sans transcription ───────────────────────────────────────
 * La fenêtre « Réunion interrompue » n'était offerte que si la transcription
 * avait déjà une ligne. Un appel dans la première minute — rien encore de
 * transcrit — effaçait le témoin : au relancement, l'accueil, et une réunion
 * restée `recording` en base. Elle est proposée dès qu'il y a de quoi la
 * reprendre : une ligne, ou un document en base.
 *
 * ── Reprise par défaut ─────────────────────────────────────────────────────
 * Sur téléphone, la PWA tuée pendant un appel se relance… et attendait un
 * choix. Oublier d'appuyer sur « Reprendre », c'est perdre la suite de la
 * réunion. La fenêtre décompte donc quelques secondes puis reprend seule ;
 * « Terminer la réunion » et « Ne pas reprendre automatiquement » restent à
 * portée pendant le décompte.
 *
 * Pas de décompte :
 * - pour une réunion qui était EN PAUSE — la reprise la ferait enregistrer ;
 * - pour une coupure ancienne (`AUTO_RESUME_MAX_AGE_MS`) : la réunion est
 *   probablement finie, l'onglet rouvert le lendemain ne doit pas capter ;
 * - quand la capture passe par le partage d'écran (son de la visio sur
 *   ordinateur) : `getDisplayMedia` exige un geste, le départ échouerait.
 *
 * Écarté : reprendre sans fenêtre. Le choix « Terminer » doit rester possible,
 * et le décompte laisse le temps de comprendre ce qui se passe.
 */
import {
  INTERRUPTED_AUTO_RESUME_S,
  INTERRUPTED_AUTO_RESUME_MAX_AGE_MS,
} from '../config/constants.js';

/**
 * @param {{session: {meetingId?: string|null}|null, history: Array}} p
 * @returns {boolean}
 */
export function canOfferResume({ session, history }) {
  if (!session) return false;
  return (Array.isArray(history) && history.length > 0) || Boolean(session.meetingId);
}

/**
 * Secondes du décompte avant la reprise d'office ; 0 = pas de reprise d'office.
 *
 * @param {object} p
 * @param {{state?: string, savedAt?: number|null}|null} p.session
 * @param {boolean} p.needsGesture - le départ demande un geste (partage d'écran)
 * @param {number} [p.now]
 * @param {number} [p.maxAgeMs]
 * @param {number} [p.delayS]
 * @returns {number}
 */
export function autoResumeDelay({
  session,
  needsGesture,
  now = Date.now(),
  maxAgeMs = INTERRUPTED_AUTO_RESUME_MAX_AGE_MS,
  delayS = INTERRUPTED_AUTO_RESUME_S,
}) {
  if (!session || session.state !== 'recording' || needsGesture) return 0;
  // Ancien format (sans date) : l'âge de la coupure est inconnu.
  if (!Number.isFinite(session.savedAt)) return 0;
  const age = now - session.savedAt;
  return age >= 0 && age <= maxAgeMs ? delayS : 0;
}

/**
 * Les deux décisions d'un coup, pour App.svelte (plafonné).
 * @param {{state?: string, savedAt?: number|null, meetingId?: string|null}|null} session
 * @param {Array} history - lignes restaurées
 * @param {{shareAudio?: boolean}} capture - utils/browserAudioSupport.js : le son
 *   de la visio passe par le partage d'écran, qui exige un geste
 * @returns {{offer: boolean, autoResumeS: number}}
 */
export function planInterruptedResume(session, history, capture = {}) {
  const offer = canOfferResume({ session, history });
  return {
    offer,
    autoResumeS: offer
      ? autoResumeDelay({ session, needsGesture: Boolean(capture?.shareAudio) })
      : 0,
  };
}
