/**
 * Filtre par tag de l'historique — `''` (toutes), `UNTAGGED` (sans tag) ou un
 * tagId.
 *
 * Il vivait dans Sidebar.svelte ; il est ici parce que le menu d'un tag
 * (components/TagMenu.svelte, « Voir ses conversations ») le pose aussi, de
 * n'importe où. La sidebar reste seule à l'afficher et à juger un tagId
 * disparu (elle le traite comme « toutes »).
 *
 * Persisté : c'est une façon de travailler (« je suis sur le client X »), pas
 * un geste ponctuel. Un stockage inaccessible (navigation privée stricte)
 * laisse un filtre qui ne survit simplement pas au rechargement.
 */
import { writable } from 'svelte/store';

export const TAG_FILTER_KEY = 'mybrief_tag_filter';
export const UNTAGGED = '__untagged__';

function initial() {
  try {
    return localStorage.getItem(TAG_FILTER_KEY) || '';
  } catch {
    return '';
  }
}

/** @type {import('svelte/store').Writable<string>} */
export const historyTagFilter = writable(initial());

/**
 * Relit le filtre enregistré — appelé par la sidebar à son montage, comme
 * quand le filtre était à elle : une sidebar remontée (tests, rechargement à
 * chaud) repart de ce qui est enregistré, pas d'une valeur restée en mémoire.
 */
export function restoreHistoryTagFilter() {
  historyTagFilter.set(initial());
}

historyTagFilter.subscribe((value) => {
  try {
    if (value) localStorage.setItem(TAG_FILTER_KEY, value);
    else localStorage.removeItem(TAG_FILTER_KEY);
  } catch {}
});
