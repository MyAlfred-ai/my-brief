/**
 * Infographies de compte rendu — état des images de la réunion AFFICHÉE.
 *
 * ── Deux infographies, deux emplacements ───────────────────────────────────
 * Une réunion peut porter celle EN GABARIT (le contenu écrit par l'IA, mis en
 * page par components/infographic/) et, si l'administration la propose, celle
 * ILLUSTRÉE (l'image dessinée par le modèle d'image). Elles vivent côte à
 * côte : chacune a son état sur le document (`infographic`,
 * `infographicIllustrated`), son cycle et son polling. `createSlot` porte la
 * mécanique UNE fois ; les deux emplacements n'en sont que deux instances —
 * dupliquer le fichier aurait donné deux pollings à corriger en double.
 *
 * ── Pourquoi un store ──────────────────────────────────────────────────────
 * App.svelte est plafonné (`max-lines`) : toute la mécanique — lecture de
 * l'état, chargement de l'image, polling pendant la génération — vit ici, et
 * ResumeOverlays s'y abonne. App ne fournit que le `meetingId` affiché.
 *
 * ── Deux sources, une préséance ────────────────────────────────────────────
 * L'ÉTAT initial vient des documents d'historique (/history renvoie
 * `infographic.status` sur chaque réunion) ; l'IMAGE et l'état FRAIS viennent
 * de GET /infographic. L'historique ne fait qu'AMORCER : une fois qu'un cycle
 * est en cours (`stamp` identique), un instantané d'historique daté ne
 * rétrograde jamais l'état obtenu de la route dédiée — sinon un rechargement
 * de la liste ferait rejouer l'animation sur une image déjà affichée.
 * `stamp` (l'updatedAt écrit par le serveur à chaque changement d'état) est ce
 * qui distingue « instantané daté » de « nouvelle génération » : une
 * régénération cochée pose un nouvel updatedAt, et l'animation repart.
 *
 * ── Polling borné ──────────────────────────────────────────────────────────
 * Le serveur règle le drapeau dans TOUS les cas de sortie (ready/error, cf.
 * lib/infographic.js) : le poll se termine toujours. Le plafond ne couvre que
 * le serveur disparu en route.
 */
import { writable, get } from 'svelte/store';
import { get as apiGet, post as apiPost } from '../services/apiClient.js';

/**
 * `status` : none | pending | loading | ready | error.
 * Une infographie prête porte SOIT `layout` (gabarit, depuis le 2026-11-17 :
 * le contenu que components/infographic/ met en page), SOIT `dataUrl` (image
 * d'avant les gabarits, servie telle quelle).
 */
const IDLE = { meetingId: null, status: 'none', dataUrl: '', layout: null, stamp: '' };

/** Le contenu prêt d'une réponse de GET /infographic, ou null. */
function readyContent(data) {
  if (data?.status !== 'ready') return null;
  if (data.layout && typeof data.layout === 'object') return { dataUrl: '', layout: data.layout };
  if (data.dataUrl) return { dataUrl: data.dataUrl, layout: null };
  return null;
}

/**
 * Cadence de relecture pendant la génération. 2 s depuis le 2026-11-17 (4 s
 * avant) : l'infographie en gabarit ne dessine plus d'image et s'écrit en même
 * temps que le compte rendu — elle est souvent prête à peine demandée, et 4 s
 * d'attente en plus se voyaient. Une lecture d'état ne coûte presque rien au
 * serveur ; l'illustrée, plus longue à venir, garde la même cadence.
 */
export const POLL_MS = 2000;
const POLL_MAX = 180; // ~6 min — au-delà du délai d'un dessin (5 min côté serveur)

/**
 * Un emplacement d'infographie : son store, et les gestes qui le font vivre.
 *
 * @param {{kind?: string, field: string}} options - `kind` : le type envoyé au
 *   serveur ('' pour celle en gabarit, qui est le défaut des routes) ;
 *   `field` : le champ d'état lu sur un élément d'historique.
 */
function createSlot({ kind = '', field }) {
  const view = writable({ ...IDLE });
  const query = kind ? `&kind=${encodeURIComponent(kind)}` : '';
  const withKind = (body) => (kind ? { ...body, kind } : body);

  let pollTimer = null;
  let pollAttempts = 0;

  function stopPolling() {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    pollAttempts = 0;
  }

  async function fetchState(meetingId) {
    const res = await apiGet(`/infographic?meetingId=${encodeURIComponent(meetingId)}${query}`);
    return res.ok ? res.data : null;
  }

  /** L'état demandé concerne-t-il toujours la réunion affichée ? */
  function stillCurrent(id, status = null) {
    const cur = get(view);
    return cur.meetingId === id && (status === null || cur.status === status);
  }

  function applyStatus(id, status, stamp) {
    stopPolling();
    if (status === 'ready') {
      view.set({ ...IDLE, meetingId: id, status: 'loading', stamp });
      loadImage(id);
    } else if (status === 'pending') {
      view.set({ ...IDLE, meetingId: id, status: 'pending', stamp });
      schedulePoll(id);
    } else {
      view.set({ ...IDLE, meetingId: id, status, stamp });
    }
  }

  async function loadImage(id) {
    const data = await fetchState(id);
    if (!stillCurrent(id, 'loading')) return;
    const stamp = data?.updatedAt || get(view).stamp;
    const content = readyContent(data);
    if (content) {
      view.set({ meetingId: id, status: 'ready', ...content, stamp });
    } else if (data?.status === 'pending') {
      applyStatus(id, 'pending', stamp);
    } else if (data) {
      // `ready` sans contenu lisible : rien à montrer — pas une miniature vide.
      const status = data.status === 'ready' ? 'none' : data.status || 'none';
      view.set({ ...IDLE, meetingId: id, status, stamp });
    } else {
      // Réseau muet : on retombe sur « rien » plutôt que de laisser un squelette
      // de chargement à demeure — la prochaine sélection retentera.
      view.set({ ...IDLE, meetingId: id, status: 'none', stamp });
    }
  }

  function schedulePoll(id) {
    pollTimer = setTimeout(async () => {
      pollAttempts += 1;
      const data = await fetchState(id);
      if (!stillCurrent(id, 'pending')) return;
      const stamp = data?.updatedAt || get(view).stamp;
      const content = readyContent(data);
      if (content) {
        stopPolling();
        view.set({ meetingId: id, status: 'ready', ...content, stamp });
        return;
      }
      if (data?.status === 'error' || data?.status === 'none') {
        stopPolling();
        view.set({ ...IDLE, meetingId: id, status: data.status, stamp });
        return;
      }
      if (pollAttempts >= POLL_MAX) {
        stopPolling();
        view.set({ ...IDLE, meetingId: id, status: 'error', stamp });
        return;
      }
      // `pending` encore, ou réseau muet (data null) : on continue, le plafond borne.
      schedulePoll(id);
    }, POLL_MS);
  }

  function reset() {
    stopPolling();
    view.set({ ...IDLE });
  }

  function sync(meetingId, items) {
    const id = meetingId == null || meetingId === '' ? null : String(meetingId);
    const current = get(view);
    if (!id) {
      if (current.meetingId !== null) reset();
      return;
    }
    const item = Array.isArray(items)
      ? items.find((it) => String(it?.meetingId ?? '') === id)
      : null;
    const status = item?.[field]?.status || 'none';
    const stamp = item?.[field]?.updatedAt || '';
    // Même réunion : l'historique ne peut qu'AVANCER le cycle, jamais le
    // rembobiner — les stamps sont des ISO comparables. `>=` et non `===` :
    // après une régénération ou une suppression lancées d'ici (stamp local plus
    // récent que le document), un instantané d'historique PÉRIMÉ rétrograderait
    // l'état — animation tuée, ancienne image rechargée.
    if (current.meetingId === id && current.stamp >= stamp) return;
    applyStatus(id, status, stamp);
  }

  async function regenerate(meetingId, language) {
    const id = String(meetingId || '');
    if (!id) return { ok: false, error: 'meeting_id_required' };
    const res = await apiPost('/infographic/regenerate', withKind({ meetingId: id, language }));
    if (!res.ok) return { ok: false, error: res.data?.error || 'network' };
    applyStatus(id, 'pending', res.data?.updatedAt || new Date().toISOString());
    return { ok: true };
  }

  async function remove(meetingId) {
    const id = String(meetingId || '');
    if (!id) return { ok: false, error: 'meeting_id_required' };
    const res = await apiPost('/infographic/delete', withKind({ meetingId: id }));
    if (!res.ok) return { ok: false, error: res.data?.error || 'network' };
    const current = get(view);
    stopPolling();
    view.set({
      ...IDLE,
      meetingId: id,
      status: 'none',
      stamp: current.meetingId === id ? current.stamp : '',
    });
    return { ok: true };
  }

  return { view, sync, regenerate, remove, reset };
}

const layoutSlot = createSlot({ field: 'infographic' });
const illustratedSlot = createSlot({ kind: 'illustrated', field: 'infographicIllustrated' });

/** L'infographie EN GABARIT de la réunion affichée. */
export const infographicView = layoutSlot.view;
/** L'infographie ILLUSTRÉE de la réunion affichée (toujours un `dataUrl`). */
export const illustratedView = illustratedSlot.view;

/**
 * Point d'entrée UNIQUE, appelé de façon réactive par ResumeOverlays avec la
 * réunion affichée et la liste d'historique courante. Idempotent : rappelé
 * avec le même état, il ne refait rien. Synchronise les DEUX emplacements.
 *
 * @param {string|null} meetingId - réunion affichée (live ou archive)
 * @param {Array} items - contenu du store d'historique
 */
export function syncInfographic(meetingId, items) {
  layoutSlot.sync(meetingId, items);
  illustratedSlot.sync(meetingId, items);
}

/**
 * Régénère l'infographie SEULE (POST /infographic/regenerate) : le serveur
 * repart des matériaux stockés de la réunion, le résumé n'est pas touché.
 * Les textes de l'image suivent la langue SÉLECTIONNÉE maintenant, pas celle
 * du résumé — passée par l'appelant : importer store.js ici (localStorage lu
 * à l'import) casserait les tests node des stores qui importent celui-ci.
 * En succès, l'animation repart ici même — sans attendre l'historique.
 * @param {string} meetingId
 * @param {string} [language] - langue de l'interface (repli serveur : celle
 *   de la réunion)
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export const regenerateInfographic = layoutSlot.regenerate;

/**
 * Dessine — ou redessine — l'infographie ILLUSTRÉE : même route, `kind:
 * 'illustrated'`. C'est aussi sa première création depuis l'onglet Résumé.
 * @type {typeof regenerateInfographic}
 */
export const regenerateIllustrated = illustratedSlot.regenerate;

/**
 * Supprime l'infographie SEULE (POST /infographic/delete) — la réunion reste.
 * Le stamp local est CONSERVÉ : les instantanés d'historique qui datent
 * d'avant la suppression portent l'ancien stamp et sont ainsi ignorés — sans
 * ça, chacun ressusciterait l'image supprimée le temps d'un aller-retour.
 * @param {string} meetingId
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export const deleteInfographic = layoutSlot.remove;

/** Supprime l'illustrée seule : celle en gabarit reste. */
export const deleteIllustrated = illustratedSlot.remove;

/** Purge totale — déconnexion, ou plus aucune réunion affichée. */
export function resetInfographic() {
  layoutSlot.reset();
  illustratedSlot.reset();
}
