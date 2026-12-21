/**
 * La zone de droite d'une réunion (MeetingDrawer), à l'ordinateur : lequel de
 * ses trois panneaux est ouvert — actions, notes, Alfred — ou aucun.
 *
 * Décision du 2026-12-13 (maquette « studio ») : la colonne fixe Actions +
 * Notes cède la place à un tiroir qu'on ouvre depuis l'en-tête de la réunion.
 * Décision du 2026-12-16 : Alfred, qui gardait sa marge à côté, rejoint ce
 * tiroir. Deux panneaux se disputaient le même coin (la pastille du dock
 * recouvrait le champ de la marge, le tiroir se posait sur la conversation) ;
 * une seule zone, trois boutons au même rang dans l'en-tête, un panneau à la
 * fois. `alfred` n'a de sens que pendant une réunion en direct : c'est
 * MeetingDrawer qui l'ignore ailleurs.
 *
 * L'état est retenu sur l'appareil : qui travaille zone ouverte la retrouve
 * ouverte à la réunion suivante. Au téléphone, il ne sert pas : les feuilles
 * de MobileMeetingOverlays et la scène d'Alfred font ce travail.
 */
import { writable, get } from 'svelte/store';

/** @typedef {'actions'|'notes'|'alfred'} DrawerTab */

export const DRAWER_TABS = ['actions', 'notes', 'alfred'];
const KEY = 'mybrief_meeting_drawer';

function readSaved() {
  try {
    const saved = localStorage.getItem(KEY);
    return DRAWER_TABS.includes(saved) ? saved : null;
  } catch {
    return null;
  }
}

function save(tab) {
  try {
    localStorage.setItem(KEY, tab || '');
  } catch {}
}

/** @type {import('svelte/store').Writable<DrawerTab|null>} */
export const meetingDrawer = writable(readSaved());

/**
 * Le bouton d'un onglet : l'ouvre, ou referme le tiroir s'il le montrait déjà.
 * @param {DrawerTab} tab
 */
export function toggleMeetingDrawer(tab) {
  if (!DRAWER_TABS.includes(tab)) return;
  const next = get(meetingDrawer) === tab ? null : tab;
  meetingDrawer.set(next);
  save(next);
}

/** @param {DrawerTab} tab */
export function showMeetingDrawerTab(tab) {
  if (!DRAWER_TABS.includes(tab)) return;
  meetingDrawer.set(tab);
  save(tab);
}

export function closeMeetingDrawer() {
  meetingDrawer.set(null);
  save(null);
}

/**
 * La hauteur de l'en-tête de la réunion affichée (LiveHeader ou MeetingHeader),
 * en pixels ; 0 tant qu'aucun n'est mesuré. La zone commence dessous : ses
 * trois boutons la surplombent. Mesurée et non fixée — un titre sur deux
 * lignes, ou des boutons passés à la ligne sur une fenêtre étroite, la
 * changent.
 */
export const meetingHeadHeight = writable(0);

/**
 * Action Svelte de l'en-tête : `<header use:trackMeetingHead>`. Publie sa
 * hauteur, la suit, et la remet à zéro quand il disparaît.
 * @param {HTMLElement} node
 */
export function trackMeetingHead(node) {
  const publish = () => meetingHeadHeight.set(node.offsetHeight || 0);
  publish();
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
  observer?.observe(node);
  return {
    destroy() {
      observer?.disconnect();
      meetingHeadHeight.set(0);
    },
  };
}
