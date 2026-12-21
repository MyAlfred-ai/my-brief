/**
 * Éditer un tag de n'importe où — la fiche en panneau latéral et le menu du
 * clic droit.
 *
 * Avant, modifier un tag demandait d'ouvrir « Réglages », puis « Mes tags »,
 * puis de retrouver le tag dans la liste : on quittait la réunion pour
 * corriger un sigle dans son contexte. Désormais chaque endroit qui montre un
 * tag (en-tête de la réunion, historique, sélecteur, filtre) peut ouvrir :
 *
 * - la FICHE du tag dans un panneau latéral (`openTagFiche`) — la même fiche
 *   que « Mes tags », montée par components/TagQuickEdit.svelte ; la réunion
 *   reste lisible à côté ;
 * - le MENU du tag au clic droit (`openTagMenu`) — couleur et forme en un
 *   clic, puis les raccourcis vers la fiche.
 *
 * Un seul panneau et un seul menu pour toute l'application : deux endroits
 * qui ouvriraient chacun le leur finiraient par en afficher deux à la fois.
 * Ce module ne fait que dire QUOI ouvrir ; l'hôte rend, les composants
 * écrivent (stores/tags.js).
 */
import { writable } from 'svelte/store';

/**
 * Ce que la fiche doit montrer d'abord : `''` (le haut de la fiche),
 * `'context'` (le champ « Que doit savoir l'IA ? »), `'rename'` (le nom en
 * saisie) ou `'form'` (le formulaire complet : motifs, couleur libre).
 * @typedef {''|'context'|'rename'|'form'} TagFicheFocus
 */

/**
 * Fiche ouverte, ou null. `seq` change à CHAQUE ouverture : rouvrir la fiche
 * déjà affichée avec « Que doit savoir l'IA ? » doit redonner le focus au
 * champ, même si le tag et le focus demandés sont les mêmes qu'avant.
 * @type {import('svelte/store').Writable<{tagId: string, focus: TagFicheFocus, seq: number}|null>}
 */
export const tagFiche = writable(null);

/**
 * Menu du clic droit, ou null. `meetingId` : la réunion d'où on l'a ouvert,
 * quand il y en a une — c'est elle que « Retirer de cette réunion » détague.
 * @type {import('svelte/store').Writable<{tagId: string, meetingId: string|null, x: number, y: number}|null>}
 */
export const tagMenu = writable(null);

let seq = 0;

/**
 * @param {string} tagId
 * @param {TagFicheFocus} [focus]
 */
export function openTagFiche(tagId, focus = '') {
  if (!tagId) return;
  tagMenu.set(null);
  tagFiche.set({ tagId, focus, seq: ++seq });
}

export function closeTagFiche() {
  tagFiche.set(null);
}

/**
 * Ouvre le menu du tag au point du clic droit. Le geste du navigateur (son
 * propre menu) est annulé, et l'événement ne remonte pas : la ligne de
 * l'historique qui contient la pastille a son propre menu, celui de la
 * réunion.
 *
 * Ouvert au clavier (touche Menu, Maj+F10), l'événement n'a pas de
 * coordonnées : le menu s'ancre alors sous l'élément.
 * @param {MouseEvent} event
 * @param {string} tagId
 * @param {string|null} [meetingId]
 */
export function openTagMenu(event, tagId, meetingId = null) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  if (!tagId) return;
  let x = event?.clientX || 0;
  let y = event?.clientY || 0;
  if (!x && !y) {
    const rect = /** @type {Element|null} */ (event?.currentTarget)?.getBoundingClientRect?.();
    if (rect) {
      x = rect.left;
      y = rect.bottom + 4;
    }
  }
  tagMenu.set({ tagId, meetingId: meetingId || null, x, y });
}

export function closeTagMenu() {
  tagMenu.set(null);
}
