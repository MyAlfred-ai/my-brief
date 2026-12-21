/**
 * Catalogue des entrées de « Réglages » — source UNIQUE de la colonne de
 * navigation que rend [SettingsPanel](../components/SettingsPanel.svelte)
 * (sidebar sur ordinateur, déroulant PanelTabs sur mobile).
 *
 * « Réglages » est l'espace du COMPTE, comme dans MIA : ce qui regarde la
 * personne connectée, jamais l'organisation (qui a l'Administration).
 *
 * UNE ENTRÉE PAR ÉCRAN, et plus aucun onglet. Chaque groupe répond à une
 * question, dans l'ordre où l'on se la pose :
 *   - « Mon compte » — qui je suis, mon compte relié, ma consommation ;
 *   - « Ce que l'IA sait » — mon contexte et mes mots : le vocabulaire qu'elle
 *     lit avant d'écrire ;
 *   - « Pendant la réunion » — ce que l'IA repère et dit tant qu'elle dure ;
 *   - « Après la réunion » — ce qu'elle devient : envoyée, entreposée ;
 *   - « Ma bibliothèque » — ce qu'on tient ;
 *   - « Cet appareil » — ce qui ne suit PAS le compte : le micro, l'extension ;
 *   - en pied de colonne, « Importer un audio », les liens et la sortie.
 *
 * La version précédente tenait en neuf entrées, dont trois pages à onglets
 * (« Préférences IA », « Pendant la réunion », « Après la réunion »). Elle a
 * été abandonnée le 2026-12-15 : le micro (technique, propre à l'appareil)
 * partageait une rangée d'onglets avec les mots remplacés et la détection
 * d'actions, « Préférences IA » ne contenait presque que le contexte, et
 * « Aide IA » existait à deux endroits. Une colonne plus longue (quatorze
 * entrées) où chaque nom dit ce que l'écran contient se lit plus vite qu'une
 * colonne courte où il faut ouvrir une page pour découvrir ses onglets.
 *
 * Trois sortes d'entrées :
 *   - les SECTIONS, qui ouvrent un écran du panneau ;
 *   - les LIENS (`href`), qui quittent l'app dans un nouvel onglet. « Aide »
 *     en est un : il ouvre la documentation en ligne. L'aide intégrée qu'il
 *     ouvrait auparavant récitait une copie de cette liste et avait fini par
 *     décrire un menu disparu ; la documentation publique (docs/user/) est
 *     désormais le seul mode d'emploi, et une seconde copie divergerait encore ;
 *   - les GESTES (`action`), qui remontent leur identifiant : « Se
 *     déconnecter » ferme le menu, à la place qu'il a dans MIA.
 * Une section SANS groupe (« Importer un audio ») se range en pied de colonne,
 * sous le filet, avec les liens et les gestes.
 *
 * Les IDENTIFIANTS `mail`, `tags` et `action-storage` sont ceux sous lesquels
 * le diagnostic du compte range ses constats (services/api/lib/configChecks.js) :
 * la pastille d'une entrée se lit directement sous son identifiant. Les écrans
 * qui ont changé d'adresse gardent l'ancienne (movedConfigTarget) : un
 * raccourci écrit avant le déménagement aboutit au bon endroit.
 *
 * AJOUTER UNE SECTION : une ligne ici, son icône dans SettingsPanel, son écran
 * dans SettingsPanel, son entrée au catalogue de recherche
 * (config/settingsSearch.js), et la page du sujet dans docs/user/.
 */
import { DOCS_URL } from './constants.js';

/**
 * @typedef {object} ConfigSection
 * @property {string} id            - identifiant de section (hash, `panelNav.active`)
 * @property {string} [group]       - clé d'intertitre dans `uiText.config` ; absente : pied de colonne
 * @property {(t: object) => string} label - libellé, résolu depuis uiText
 * @property {'connectable'|'feedback'|'session'|'aiHelp'|'myBrain'|'mcp'|'browser'} [requires] -
 *   condition d'affichage, cf. visibleConfigSections()
 * @property {string} [href]        - entrée LIEN : s'ouvre dans un nouvel onglet, jamais sélectionnée
 * @property {string} [action]      - entrée GESTE : identifiant remonté au clic, jamais sélectionnée
 * @property {boolean} [danger]     - geste qui met fin à quelque chose (rouge)
 */

/** @type {ConfigSection[]} — dans l'ordre de la colonne. */
export const CONFIG_SECTIONS = [
  // ── Mon compte ──
  // Qui je suis : identité, groupe, langue, mot de passe. C'était le menu
  // déroulant du nom ; c'est la page d'accueil des réglages.
  { id: 'profile', group: 'groupAccount', label: (t) => t.config.profileSection },
  // Le compte relié sert aux actions, mais c'est d'abord une affaire de
  // compte : il a sa page, avec le nom qu'elle porte dans MIA.
  {
    id: 'mail',
    group: 'groupAccount',
    label: (t) => t.config.mailSection,
    requires: 'connectable',
  },
  // « Mes statistiques », qui était un panneau à part : sa consommation est
  // une affaire de compte comme les autres.
  { id: 'usage', group: 'groupAccount', label: (t) => t.config.usageSection },
  // Les jetons que je donne à mes assistants IA (MIA, Claude…) pour lire mes
  // réunions : seulement là où l'administration a ouvert le serveur MCP — ou
  // si j'en garde un, pour pouvoir le révoquer service fermé.
  { id: 'mcp', group: 'groupAccount', label: (t) => t.configMcp.sectionLabel, requires: 'mcp' },

  // ── Ce que l'IA sait : le vocabulaire qu'elle lit avant d'écrire ──
  // Les trois contextes sur une page : celui de l'organisation (lu, pas
  // modifiable d'ici), le mien, ceux de mes tags.
  { id: 'context', group: 'groupKnowledge', label: (t) => t.config.contextSection },
  // Les « Mots remplacés » s'ajoutent à ceux de l'organisation (Administration
  // → Entreprise), sans les rouvrir.
  { id: 'corrections', group: 'groupKnowledge', label: (t) => t.config.correctionsSection },

  // ── Pendant la réunion : ce que l'IA y repère, ce que l'IA y dit ──
  { id: 'detection', group: 'meetingSection', label: (t) => t.config.detectionSection },
  // Seulement pour un compte dont le groupe y a droit.
  {
    id: 'aiHelp',
    group: 'meetingSection',
    label: (t) => t.config.aiHelpSection,
    requires: 'aiHelp',
  },

  // ── Après la réunion : une action = une entrée ──
  { id: 'action-mail', group: 'actionsSection', label: (t) => t.config.actionMailSection },
  { id: 'action-storage', group: 'actionsSection', label: (t) => t.config.actionStorageSection },
  // Le cerveau partagé de l'équipe reçoit les réunions : seulement là où
  // l'administration a branché myBrain — ailleurs, l'écran n'aurait rien à
  // régler.
  {
    id: 'action-mybrain',
    group: 'actionsSection',
    label: (t) => t.configMyBrain.sectionLabel,
    requires: 'myBrain',
  },

  // ── Ma bibliothèque ──
  { id: 'templates', group: 'groupLibrary', label: (t) => t.buttons.myTemplates },
  { id: 'tags', group: 'groupLibrary', label: (t) => t.buttons.myTags },

  // ── Cet appareil : ce qui ne suit pas le compte ──
  // Un identifiant de micro n'a aucun sens d'une machine à l'autre
  // (stores/audioDevices.js) : rangé à part de ce qui se règle une fois pour
  // toutes.
  { id: 'audio', group: 'groupDevice', label: (t) => t.config.audioNav },
  // L'extension se lie au navigateur ouvert : jamais dans l'app mobile.
  {
    id: 'extension',
    group: 'groupDevice',
    label: (t) => t.config.extensionSection,
    requires: 'browser',
  },

  // ── Pied de colonne ──
  // « Importer un audio » ne règle rien : c'est un geste, hors des groupes.
  { id: 'import', label: (t) => t.config.importSection },
  // Liens. Le formulaire de remontées vivait en bas de l'aide intégrée : sans
  // cette entrée, il n'aurait plus eu aucun accès. Son adresse est propre à
  // l'installation (FEEDBACK_URL côté API) : elle est posée par
  // visibleConfigSections().
  { id: 'help', label: (t) => t.buttons.help, href: DOCS_URL },
  { id: 'feedback', label: (t) => t.buttons.feedback, requires: 'feedback' },
  // La sortie ferme la colonne : c'est là qu'on la cherche une fois qu'il n'y
  // a plus de menu derrière le nom.
  {
    id: 'logout',
    label: (t) => t.buttons.logout,
    action: 'logout',
    danger: true,
    requires: 'session',
  },
];

/**
 * Les entrées réellement affichables sur cette installation, pour ce compte et
 * sur cet appareil.
 *
 * @param {{connectable?: boolean, feedbackUrl?: string, docsUrl?: string,
 *   signedIn?: boolean, aiHelp?: boolean, myBrain?: boolean, mcp?: boolean,
 *   browser?: boolean}} [ctx] -
 *   `connectable` : un fournisseur est proposé à la liaison (Google ou
 *   Microsoft). Sans lui, la page « Comptes connectés » n'aurait aucun bouton.
 *   `feedbackUrl` : formulaire de remontées de l'installation ; vide,
 *   « Déclarer un bug » est retiré. `docsUrl` : documentation de
 *   l'installation ; vide, celle de DOCS_URL. `signedIn` : une session nommée
 *   est ouverte ; sans elle, rien dont se déconnecter. `aiHelp` : le groupe du
 *   compte a droit à l'Aide IA. `myBrain` : l'administration a branché myBrain
 *   et ne l'a pas fermé (stores/myBrain.js). `mcp` : le serveur MCP est
 *   ouvert, ou le compte garde un jeton à révoquer (stores/mcp.js). `browser` : navigateur
 *   d'ordinateur, où l'extension peut s'installer.
 * @returns {ConfigSection[]}
 */
export function visibleConfigSections({
  connectable = false,
  feedbackUrl = '',
  docsUrl = '',
  signedIn = false,
  aiHelp = false,
  myBrain = false,
  mcp = false,
  browser = false,
} = {}) {
  const hrefs = { help: docsUrl || DOCS_URL, feedback: feedbackUrl };
  const met = {
    connectable,
    feedback: !!feedbackUrl,
    session: signedIn,
    aiHelp,
    myBrain,
    mcp,
    browser,
  };
  return CONFIG_SECTIONS.filter((s) => !s.requires || met[s.requires]).map((s) =>
    s.id in hrefs ? { ...s, href: hrefs[s.id] } : s,
  );
}

/**
 * Écrans qui ont changé d'adresse. Les pages à onglets ont disparu le
 * 2026-12-15 : chacun de leurs onglets est une entrée de la colonne. Clé :
 * `section`, ou `section/onglet` (l'onglet l'emporte).
 */
const MOVED = {
  ai: ['context', ''],
  'ai/aiHelp': ['aiHelp', ''],
  'ai/detection': ['detection', ''],
  'ai/corrections': ['corrections', ''],
  meeting: ['audio', ''],
  'meeting/corrections': ['corrections', ''],
  'meeting/detection': ['detection', ''],
  'meeting/aiHelp': ['aiHelp', ''],
  actions: ['action-mail', ''],
  'actions/storage': ['action-storage', ''],
  'actions/mybrain': ['action-mybrain', ''],
  tools: ['import', ''],
};

/**
 * La place d'aujourd'hui d'un écran désigné par son ancienne adresse — ou
 * `null` si l'adresse est toujours la bonne.
 *
 * @param {string} section
 * @param {string} [sub]
 * @returns {{section: string, sub: string}|null}
 */
export function movedConfigTarget(section, sub = '') {
  const to = MOVED[`${section}/${sub}`] || MOVED[section];
  return to ? { section: to[0], sub: to[1] } : null;
}
