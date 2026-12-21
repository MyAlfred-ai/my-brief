/**
 * Pause SUBIE — la « pause » que le système envoie pendant un appel, reprise
 * d'elle-même quand l'appel est fini.
 *
 * ── Le trou ────────────────────────────────────────────────────────────────
 * L'action `pause` de Media Session met la réunion en pause (App.svelte) : un
 * bouton de casque ne doit pas la clore. Mais le navigateur l'envoie aussi
 * quand le téléphone prend l'audio pour un appel, et rien ne garantit l'action
 * `play` à la fin. La réunion restait alors en pause après l'appel, jusqu'à ce
 * que quelqu'un s'en aperçoive : tout ce qui s'était dit entre-temps, perdu.
 *
 * ── Distinguer l'appel du casque ───────────────────────────────────────────
 * La page ne sait pas qui a envoyé `pause`. Un appel, lui, laisse des traces
 * dans la minute : la page passe en arrière-plan (écran d'appel), ou le micro
 * tombe (piste muette, contexte interrompu, trames arrêtées — le garde de
 * capture le voit, `isInterrupted`). Un bouton de casque ne fait ni l'un ni
 * l'autre : sa pause reste une pause, comme avant.
 *
 * ── La reprise ─────────────────────────────────────────────────────────────
 * Pause subie, page revenue au premier plan depuis `settleMs`, micro rétabli :
 * la réunion reprend, et l'appelant écrit le trou dans la transcription. Micro
 * encore bloqué au bout de `forceMs` (iOS attend parfois un toucher) : la
 * réunion reprend quand même, le garde de capture demande de toucher l'écran.
 *
 * Tout geste de l'utilisateur sur la pause (Pause, Reprendre, Terminer)
 * désarme : son choix passe avant.
 *
 * ⚠️ Non mesuré sur téléphone : quel navigateur envoie `pause` pour un appel,
 * et à quel moment (sonnerie, décroché), personne ne l'a relevé.
 */
import {
  SYSTEM_PAUSE_DISRUPTION_WINDOW_MS,
  SYSTEM_PAUSE_SETTLE_MS,
  SYSTEM_PAUSE_FORCE_MS,
} from '../../config/constants.js';

const TICK_MS = 1000;

/**
 * @param {object} deps
 * @param {() => boolean} deps.isPaused - réunion en cours ET en pause
 * @param {() => boolean} deps.isInterrupted - le micro ne rend plus de son (garde de capture)
 * @param {(info: {durationMs: number}) => void} deps.resume - reprendre ; `durationMs` : durée de la pause subie
 * @param {Document} [deps.doc]
 * @param {() => number} [deps.now]
 * @param {object} [deps.timing] - seuils (tests)
 */
export function createSystemPause({
  isPaused,
  isInterrupted,
  resume,
  doc = typeof document !== 'undefined' ? document : null,
  now = Date.now,
  timing = {},
}) {
  const {
    windowMs = SYSTEM_PAUSE_DISRUPTION_WINDOW_MS,
    settleMs = SYSTEM_PAUSE_SETTLE_MS,
    forceMs = SYSTEM_PAUSE_FORCE_MS,
  } = timing;

  /** Instant de la pause système ; null = rien d'armé. */
  let pausedAt = null;
  let disrupted = false;
  let visibleSince = null;
  let timer = null;

  const hidden = () => Boolean(doc) && doc.visibilityState === 'hidden';

  function disarm() {
    pausedAt = null;
    disrupted = false;
    visibleSince = null;
    if (timer) clearInterval(timer);
    timer = null;
    doc?.removeEventListener('visibilitychange', tick);
  }

  function tick() {
    if (pausedAt === null) return;
    if (!isPaused()) return disarm(); // reprise ou arrêt passés par ailleurs
    const t = now();
    if (!disrupted) {
      if (hidden() || isInterrupted()) disrupted = true;
      else if (t - pausedAt > windowMs)
        return disarm(); // une vraie pause
      else return;
    }
    if (hidden()) {
      visibleSince = null;
      return;
    }
    if (visibleSince === null) visibleSince = t;
    const shown = t - visibleSince;
    if (shown >= forceMs || (shown >= settleMs && !isInterrupted())) {
      const durationMs = t - pausedAt;
      disarm();
      resume({ durationMs });
    }
  }

  return {
    /** Le système vient de mettre la réunion en pause (action `pause` de Media Session). */
    paused() {
      disarm();
      pausedAt = now();
      doc?.addEventListener('visibilitychange', tick);
      timer = setInterval(tick, TICK_MS);
      tick();
    },

    /** L'utilisateur a choisi (Pause, Reprendre, Terminer) : rien à reprendre seul. */
    clear: disarm,

    /** Pause système en attente de reprise (tests, diagnostic). */
    get armed() {
      return pausedAt !== null;
    },

    /** Vérification immédiate (tests). */
    tick,
  };
}
