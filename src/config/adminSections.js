/**
 * Catalogue des pages de l'Administration — source UNIQUE de la colonne que
 * rend [AdminPanel](../components/AdminPanel.svelte) (sidebar sur ordinateur,
 * déroulant PanelTabs sur mobile), et des pages que la recherche des réglages
 * sait ouvrir (config/settingsSearch.js).
 *
 * Il vivait dans AdminPanel, icônes comprises. La recherche en a besoin hors
 * du panneau : depuis « Réglages », un administrateur qui tape « logo » doit
 * trouver « Marque & apparence » sans savoir que c'est une affaire
 * d'organisation. Comme pour configSections.js, ne restent dans le panneau que
 * les icônes — des composants Svelte, qui n'ont rien à faire ici.
 *
 * Un TABLEAU DE BORD pour accueil, puis cinq GROUPES rangés par MOMENT, comme
 * la colonne de « Réglages » : les personnes, pendant la réunion, après la
 * réunion, l'organisation, les fournisseurs. Une page par SUJET : le modèle de
 * rédaction vit avec les templates, l'infographie avec son moteur. Les
 * rubriques d'avant (Modèles IA, Capacités, Coûts) suivaient la technique : il
 * fallait savoir que l'infographie illustrée était un « modèle » pour la
 * trouver.
 *
 * Les identifiants sous lesquels le diagnostic du serveur
 * (lib/configChecks.js) range ses constats sont GARDÉS : `ai` est « Clés
 * API », `branding` « Identité », `company` « Vocabulaire et corrections »,
 * `actions` « Envoi et dépôt », `auth` « Connexion », `stats`
 * « Consommation ».
 *
 * AJOUTER UNE PAGE : une ligne ici, son icône et son écran dans AdminPanel, ses
 * réglages dans config/settingsSearch.js, et la page du sujet dans
 * docs/user/admin/.
 */

/**
 * Groupes, dans l'ordre de la colonne — clé stable, la langue change le
 * libellé.
 *
 * @type {Record<string, {label: (t: object) => string}>}
 */
export const ADMIN_RUBRICS = {
  people: { label: (t) => t.adminPanel.groupPeople },
  during: { label: (t) => t.adminPanel.groupDuring },
  after: { label: (t) => t.adminPanel.groupAfter },
  organization: { label: (t) => t.adminPanel.groupOrganization },
  providers: { label: (t) => t.adminPanel.groupProviders },
};

/**
 * @typedef {object} AdminSection
 * @property {string} id       - identifiant de page (`panelNav.active`, constats du diagnostic)
 * @property {string} [rubric] - clé de ADMIN_RUBRICS ; absente : le tableau de bord, en tête
 * @property {(t: object) => string} label
 */

/** @type {AdminSection[]} — dans l'ordre de la colonne. */
export const ADMIN_SECTIONS = [
  // Hors groupe, en tête : l'accueil de l'administration.
  { id: 'dashboard', label: (t) => t.adminDashboard.tabLabel },
  // Les personnes — les comptes, les groupes (leurs droits et leur crédit de
  // temps, avec son suivi), puis la façon dont on se connecte.
  { id: 'users', rubric: 'people', label: (t) => t.adminUsers.tabLabel },
  { id: 'groups', rubric: 'people', label: (t) => t.adminPanel.pageGroups },
  { id: 'auth', rubric: 'people', label: (t) => t.adminPanel.pageAuth },
  // Pendant la réunion — ce qui écrit, puis ce qui intervient.
  { id: 'transcription', rubric: 'during', label: (t) => t.adminPanel.pageTranscription },
  { id: 'aihelp', rubric: 'during', label: (t) => t.adminAiHelp.tabLabel },
  // Après la réunion — le compte rendu (son modèle ET ses templates),
  // l'infographie (gabarits, illustrée, moteur), les boutons d'envoi, MyBrain,
  // puis le serveur MCP qui ouvre les réunions aux assistants IA (MIA,
  // Claude…).
  { id: 'summary', rubric: 'after', label: (t) => t.adminPanel.pageSummary },
  { id: 'infographic', rubric: 'after', label: (t) => t.adminPanel.pageInfographic },
  { id: 'actions', rubric: 'after', label: (t) => t.adminPanel.pageActions },
  { id: 'mybrain', rubric: 'after', label: (t) => t.adminMyBrain.tabLabel },
  { id: 'mcp', rubric: 'after', label: (t) => t.adminMcp.tabLabel },
  // L'organisation — ce qu'on en voit (BrandingTab, vue `look`), puis ses mots.
  { id: 'branding', rubric: 'organization', label: (t) => t.adminPanel.pageBranding },
  { id: 'company', rubric: 'organization', label: (t) => t.adminPanel.pageCompany },
  // Fournisseurs et coûts — les clés, puis ce que l'installation dépense.
  { id: 'ai', rubric: 'providers', label: (t) => t.adminAi.tabLabel },
  { id: 'stats', rubric: 'providers', label: (t) => t.adminStats.tabLabel },
];
