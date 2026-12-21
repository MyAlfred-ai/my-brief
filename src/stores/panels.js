/**
 * Panneau plein écran actif — « Réglages » (le compte de l'utilisateur) ou
 * Administration (l'organisation). Deux espaces, deux boutons sur la carte du
 * compte, comme dans MIA : une page n'est que dans l'un des deux.
 *
 * Remplace trois booléens `showConfig`/`showUserTemplates`/`showAdmin`
 * d'App.svelte dont l'exclusion mutuelle était réécrite à la main dans chaque
 * branche du menu (les trois panneaux sont `flex: 1` du même layout : ouverts
 * ensemble ils se partageraient la largeur). Une seule valeur rend l'exclusion
 * STRUCTURELLE : ouvrir l'un ferme l'autre, il n'y a plus rien à maintenir.
 *
 * Le hash reste la source de vérité au chargement et au retour arrière
 * (deep-links #config / #my-templates / #my-tags / #my-stats / #admin, callback OAuth Gmail
 * qui revient sur #config) : App.svelte écoute hashchange et appelle
 * syncFromHash.
 * Les effets de bord de fermeture (recharger templates/statut mail) restent
 * dans App.svelte — le store ne connaît que la navigation.
 */
import { writable, derived, get } from 'svelte/store';

/** @typedef {'config'|'admin'} PanelName */

export const PANEL_HASHES = {
  config: '#config',
  admin: '#admin',
};

/**
 * Anciens panneaux devenus des SECTIONS des réglages — tout ce qui regarde le
 * compte tient désormais dans un seul panneau, dont la colonne de gauche porte
 * toute la navigation (« Mes statistiques » y est la page « Usage & crédits »).
 * Leurs hash restent valables : ils sont dans des favoris, dans la
 * documentation, et rien ne justifie de les casser.
 */
export const SECTION_HASHES = {
  '#my-templates': 'templates',
  '#my-tags': 'tags',
  '#my-stats': 'usage',
};

/** @param {string} hash @returns {PanelName|null} */
export function panelFromHash(hash) {
  if (SECTION_HASHES[hash]) return 'config';
  const entry = Object.entries(PANEL_HASHES).find(([, h]) => h === hash);
  return entry ? /** @type {PanelName} */ (entry[0]) : null;
}

/** @type {import('svelte/store').Writable<PanelName|null>} */
export const activePanel = writable(null);

/**
 * Ouvre `name` (et ferme l'éventuel autre panneau — une seule valeur).
 * `section` préselectionne une entrée de sa colonne de gauche : c'est ce qui
 * permet à « Mes tags » ou « Importer un audio » d'ouvrir le panneau
 * DIRECTEMENT sur le bon écran, sans étape intermédiaire ; `sub`, l'un de ses
 * onglets.
 *
 * Depuis l'AUTRE panneau (une recherche dans « Réglages » qui mène à
 * l'administration), la sélection ne peut pas être posée sur la nav en place :
 * elle appartient au panneau qui se ferme, et le nouveau, en s'enregistrant,
 * repartirait sur sa page d'accueil. Elle est posée sur une nav VIDE, que
 * registerPanelNav() garde.
 */
export function openPanel(name, section = '', sub = '') {
  if (!PANEL_HASHES[name]) return;
  // Ouverte depuis l'extérieur des réglages (ou depuis une autre page seule),
  // une page de SOLO_SECTIONS s'affiche SEULE — cf. soloPage.
  const solo =
    name === 'config' &&
    SOLO_SECTIONS.includes(section) &&
    (get(activePanel) !== 'config' || !!get(soloPage));
  soloSection.set(solo ? section : '');
  activePanel.set(name);
  if (section) {
    panelNav.update((nav) =>
      nav.owner && nav.owner !== name
        ? { ...EMPTY_NAV, active: section, sub }
        : { ...nav, active: section, sub },
    );
  }
  // Une page seule garde SON adresse (#my-tags) : recharger la rouvre seule.
  window.location.hash = (solo && hashOfSection(section)) || PANEL_HASHES[name];
}

/**
 * Ferme le panneau actif et nettoie le hash correspondant — le hash étant
 * relu au chargement et à chaque hashchange, le laisser rouvrirait le
 * panneau au premier retour arrière du navigateur.
 */
export function closePanel() {
  activePanel.set(null);
  soloSection.set('');
  if (panelFromHash(window.location.hash)) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

/**
 * Aligne le store sur le hash courant (chargement initial, hashchange). Un
 * hash d'ancien panneau (#my-tags…) ouvre la configuration SUR sa section :
 * sans ça le lien aboutirait au panneau, mais pas à l'écran attendu.
 */
export function syncFromHash() {
  const hash = window.location.hash;
  activePanel.set(panelFromHash(hash));
  const section = SECTION_HASHES[hash];
  // L'adresse d'une page qui s'ouvre seule l'ouvre seule (lien, rechargement) ;
  // toute autre adresse de « Réglages » y met fin.
  soloSection.set(SOLO_SECTIONS.includes(section) ? section : '');
  // Déjà sur la page (openPanel vient de poser ce hash) : ne pas la
  // resélectionner, l'onglet visé serait perdu.
  if (section && get(panelNav).active !== section) selectPanelSection(section);
}

// ── Navigation de sections du panneau ouvert ─────────────────────────────────
//
// Les sections (« Réglages audio », « Mes tags », « Aide », …) s'affichent
// dans la SIDEBAR, à la place de l'historique — plus dans une barre d'onglets
// en haut du panneau. Le panneau reste le seul à connaître sa liste (elle
// dépend de ses plafonds et de la langue) : il l'ENREGISTRE ici, la sidebar ne
// fait que la rendre et remonter la sélection.
//
// `group` porte l'intertitre sous lequel l'entrée se range. Il est répété sur
// chaque entrée plutôt que porté par une liste de groupes : la sidebar ouvre
// un intertitre quand la valeur CHANGE, ce qui garde l'ordre des entrées comme
// seule source de vérité — impossible d'avoir un groupe vide ou orphelin.
//
// `href` fait d'une entrée un LIEN (« Aide ») : rendu en `<a>` qui s'ouvre dans
// un nouvel onglet, hors de la liste d'onglets, et jamais sélectionné.
// `action` en fait un GESTE (« Se déconnecter ») : un bouton, rangé avec les
// liens, qui remonte son identifiant au lieu d'ouvrir un écran.
//
// `collapsible` (Administration) : les groupes deviennent des RUBRIQUES qu'on
// replie. Chaque entrée porte alors `groupId` (clé stable, la langue change le
// libellé) et `groupIcon`.
// `fixed` avec `collapsible` : même dessin (l'icône sur la rubrique, ses pages
// sous un trait), mais rien ne se replie — toutes les pages restent visibles.
//
// `sub` désigne un onglet À L'INTÉRIEUR de la section active (« Actions » →
// « Entreposer ») : c'est ce qui permet à un raccourci d'aboutir au bon écran
// d'une page qui en regroupe plusieurs.

const EMPTY_NAV = {
  owner: null,
  title: '',
  items: [],
  active: '',
  sub: '',
  collapsible: false,
  fixed: false,
};

/**
 * @type {import('svelte/store').Writable<{
 *   owner: PanelName|null,
 *   title: string,
 *   items: { id: string, label: string, icon: any, group?: string, groupId?: string,
 *     groupIcon?: any, href?: string, action?: string, danger?: boolean }[],
 *   active: string,
 *   sub: string,
 *   collapsible: boolean,
 *   fixed: boolean,
 * }>}
 */
export const panelNav = writable(EMPTY_NAV);

/**
 * Déclare (ou met à jour) les sections du panneau `owner`.
 *
 * La section active survit à un ré-enregistrement du MÊME panneau : la liste
 * est ré-enregistrée quand un plafond arrive du serveur ou que la langue
 * change, et repartir à la première section à chaque rafraîchissement ferait
 * sauter l'écran sous l'utilisateur.
 *
 * Elle survit aussi à une nav VIDE (owner `null`) : c'est le cas d'un
 * `openPanel('config', 'tags')` ou d'un deep-link `#my-tags`, où la section est
 * choisie AVANT que le panneau ne soit monté. La perdre là renverrait tout
 * raccourci vers la première section.
 *
 * En revanche un changement de panneau (config → admin) repart sur la section
 * par défaut du nouveau : ses identifiants n'ont rien à voir.
 */
export function registerPanelNav(
  owner,
  { title, items, active, collapsible = false, fixed = false },
) {
  panelNav.update((nav) => {
    const kept = !!nav.active && (nav.owner === owner || nav.owner === null);
    return {
      owner,
      title,
      items,
      active: kept ? nav.active : active,
      sub: kept ? nav.sub : '',
      collapsible,
      fixed,
    };
  });
}

/**
 * Sélectionne une section du panneau ouvert (sidebar, deep-link) et, si elle
 * en a, l'un de ses onglets. Sans `sub`, la section s'ouvre sur son premier
 * onglet — y compris quand on y revient depuis la colonne.
 */
export function selectPanelSection(id, sub = '') {
  // Quitter la page ouverte seule, c'est entrer dans les réglages : y revenir
  // par leur menu ne doit pas la rouvrir seule.
  if (id !== get(soloSection)) soloSection.set('');
  panelNav.update((nav) => ({ ...nav, active: id, sub }));
}

/**
 * Retire la nav de `owner` — et de lui seul. Au passage config → admin,
 * Svelte MONTE le nouveau panneau avant de démonter l'ancien (ordre des blocs
 * {#if} du layout) : un clear inconditionnel effacerait la nav que l'autre
 * vient d'enregistrer.
 */
export function clearPanelNav(owner) {
  panelNav.update((nav) => (nav.owner === owner ? EMPTY_NAV : nav));
}

// ── Pages ouvertes seules ────────────────────────────────────────────────────
//
// « Mes tags » et « Mes templates » sont des pages des réglages, mais on y va
// depuis la colonne de gauche (ses deux tuiles), depuis « Gérer les tags… » ou
// depuis le choix d'un template : en plein travail, pas pour régler son
// compte. Ouvertes de là, elles s'affichent SEULES — la colonne garde
// « Accueil » et la liste des réunions au lieu de devenir le menu des
// réglages, où leur entrée était la dernière, sous la carte du compte, et d'où
// la liste avait disparu. Leur tuile est allumée ; « Accueil », une réunion
// ou Échap en font sortir.
//
// Depuis le menu des réglages, elles restent des pages comme les autres : la
// valeur n'est posée que par openPanel(), jamais par selectPanelSection().
// Alternative écartée : les sortir des réglages — leurs adresses (#my-tags,
// #my-templates), la recherche de réglages et la documentation y mènent.

/** Les pages des réglages qui s'ouvrent seules. */
export const SOLO_SECTIONS = ['tags', 'templates'];

/** L'adresse propre d'une page (#my-tags), si elle en a une. */
const hashOfSection = (section) =>
  Object.keys(SECTION_HASHES).find((hash) => SECTION_HASHES[hash] === section) || '';

/** La page demandée seule — à lire par `soloPage`, qui vérifie qu'elle l'est encore. */
const soloSection = writable('');

/**
 * La page des réglages affichée seule (`'tags'`, `'templates'`), ou `''`.
 * Vraie seulement tant que « Réglages » est ouvert SUR cette page : changer
 * de page, par le déroulant du téléphone ou un lien de la page, y met fin.
 */
export const soloPage = derived(
  [activePanel, panelNav, soloSection],
  ([$activePanel, $panelNav, $soloSection]) =>
    $activePanel === 'config' && $soloSection && $panelNav.active === $soloSection
      ? $soloSection
      : '',
);
