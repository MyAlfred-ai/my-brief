/**
 * Le refus d'une écriture de tag, dit à l'utilisateur — un toast, avec les
 * libellés d'erreur de « Mes tags ».
 *
 * Les stores de tags renvoient un slug (`duplicate_label`, `network`…) et ne
 * parlent jamais à l'utilisateur ; ceux qui écrivent un tag HORS de « Mes
 * tags » (en-tête de la réunion, menu du clic droit) passent par ici pour
 * dire la même chose de la même façon. Extrait d'App.svelte, qui en avait sa
 * copie.
 */
import { get } from 'svelte/store';
import { uiText } from '../store.js';
import { showToast } from '../stores/toasts.js';

/** @param {string} slug slug d'erreur du serveur, ou `network` */
export function showTagError(slug) {
  const errors = get(uiText).tagsPanel.errors;
  showToast(errors[slug] || errors.network, 'error', 5000);
}
