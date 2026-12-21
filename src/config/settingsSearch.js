/**
 * Catalogue de la recherche dans les réglages — ce qu'on peut y trouver, et
 * où ça mène. Le moteur (classement, accents, fautes de frappe) est dans
 * utils/settingsSearch.js ; le champ dans components/SettingsSearch.svelte.
 *
 * Deux sortes d'entrées :
 *   - les PAGES, tirées des catalogues des deux colonnes
 *     (configSections.js, adminSections.js) : une page ajoutée là est
 *     trouvable sans rien écrire ici ;
 *   - les RÉGLAGES d'une page (SETTING_ENTRIES) : une carte, une tuile, une
 *     pastille. Leur titre est le libellé qu'affiche l'écran — c'est par lui
 *     que utils/revealSetting.js retrouve le réglage pour l'allumer.
 *
 * Les mots qu'on tape ne sont pas toujours ceux de l'écran (« micro » pour
 * « Réglages audio », « slogan » pour « Phrase d'accueil ») : chaque entrée
 * peut avoir ses synonymes dans `uiText.settingsSearch.keywords`, sous sa clé
 * (`config.audio`, `admin.branding.logo`…), en français ET en anglais.
 *
 * Un administrateur trouve aussi, depuis « Réglages », les réglages de
 * l'administration (et l'inverse) : on ne sait pas toujours si la langue ou
 * le modèle de compte rendu se règlent pour soi ou pour tous.
 *
 * AJOUTER UN RÉGLAGE : une ligne dans SETTING_ENTRIES, avec le libellé de son
 * titre à l'écran ; ses synonymes dans uiText.js, FR et EN.
 */
import { ADMIN_RUBRICS, ADMIN_SECTIONS } from './adminSections.js';
import { CONFIG_SECTIONS } from './configSections.js';
import { normalizeSearchText } from '../utils/settingsSearch.js';

/**
 * @typedef {object} SettingEntry
 * @property {string} key          - `panneau.page.réglage`, clé des synonymes
 * @property {'config'|'admin'} panel
 * @property {string} section      - identifiant de la page dans sa colonne
 * @property {string} [sub]        - vue d'une page de l'administration
 * @property {(t: object) => string} title - le titre du réglage À L'ÉCRAN
 * @property {(t: object) => string[]} [terms] - libellés de champs de la carte
 * @property {'password'|'systemAudio'} [requires] - condition d'affichage de la carte
 */

/** @type {SettingEntry[]} — les réglages d'une page, dans l'ordre des pages. */
export const SETTING_ENTRIES = [
  // ── Réglages › Mon profil ──
  {
    key: 'config.profile.identity',
    panel: 'config',
    section: 'profile',
    title: (t) => t.profile.identityTitle,
    terms: (t) => [t.profile.nameLabel, t.profile.emailLabel, t.account.groupsLabel],
  },
  {
    key: 'config.profile.language',
    panel: 'config',
    section: 'profile',
    title: (t) => t.profile.languageTitle,
    terms: (t) => [t.app.languageNames.fr, t.app.languageNames.en],
  },
  {
    key: 'config.profile.password',
    panel: 'config',
    section: 'profile',
    requires: 'password',
    title: (t) => t.profile.securityTitle,
    terms: (t) => [t.account.changePasswordTitle],
  },
  // ── Réglages › Ce que l'IA sait › Mon contexte ──
  {
    key: 'config.context.org',
    panel: 'config',
    section: 'context',
    title: (t) => t.config.orgContextTitle,
  },
  {
    key: 'config.context.me',
    panel: 'config',
    section: 'context',
    title: (t) => t.config.contextMeTitle,
  },
  {
    key: 'config.context.tags',
    panel: 'config',
    section: 'context',
    title: (t) => t.config.tagContextsTitle,
  },
  // ── Réglages › Pendant la réunion › Détection d'actions ──
  // (le rythme et le banc d'essai sont sous « Réglages avancés » : la
  // recherche déplie le repli, cf. utils/revealSetting.js)
  {
    key: 'config.detection.state',
    panel: 'config',
    section: 'detection',
    title: (t) => t.configActionDetection.stateTitle,
    terms: (t) => [t.configActionDetection.enabledLabel],
  },
  {
    key: 'config.detection.what',
    panel: 'config',
    section: 'detection',
    title: (t) => t.configActionDetection.whatTitle,
    terms: (t) => [
      t.configActionDetection.sensitivityLabel,
      t.configActionDetection.triggerWordsLabel,
      t.configActionDetection.allowUpdatesLabel,
    ],
  },
  {
    key: 'config.detection.pace',
    panel: 'config',
    section: 'detection',
    title: (t) => t.configActionDetection.paceTitle,
    terms: (t) => [t.configActionDetection.windowLabel, t.configActionDetection.intervalLabel],
  },
  {
    key: 'config.detection.test',
    panel: 'config',
    section: 'detection',
    title: (t) => t.configActionDetection.testTitle,
    terms: (t) => [t.configActionDetection.sampleLabel, t.configActionDetection.testRun],
  },
  // ── Réglages › Ce que l'IA sait › Mots remplacés ──
  {
    key: 'config.corrections.learn',
    panel: 'config',
    section: 'corrections',
    title: (t) => t.configCorrections.learnTitle,
    terms: (t) => [t.configCorrections.learnLabel],
  },
  {
    key: 'config.corrections.list',
    panel: 'config',
    section: 'corrections',
    title: (t) => t.configCorrections.card.title,
    terms: (t) => [t.adminTranscriptCorrections.fromHeader, t.adminTranscriptCorrections.toHeader],
  },
  // ── Réglages › Pendant la réunion › Aide IA ──
  {
    key: 'config.aiHelp.start',
    panel: 'config',
    section: 'aiHelp',
    title: (t) => t.aiHelp.prefs.startTitle,
    terms: (t) => [t.aiHelp.prefs.startSwitch],
  },
  {
    key: 'config.aiHelp.sounds',
    panel: 'config',
    section: 'aiHelp',
    title: (t) => t.aiHelp.prefs.soundsTitle,
    terms: (t) => Object.values(t.aiHelp.prefs.sounds).map((sound) => sound.label),
  },
  {
    key: 'config.aiHelp.voice',
    panel: 'config',
    section: 'aiHelp',
    title: (t) => t.aiHelp.prefs.voiceTitle,
    terms: (t) => [
      t.aiHelp.prefs.voiceSwitch,
      t.aiHelp.prefs.engineLabel,
      ...Object.values(t.aiHelp.prefs.engines).map((engine) => engine.label),
    ],
  },
  // ── Réglages › Cet appareil › Micro et son ──
  {
    key: 'config.audio.mic',
    panel: 'config',
    section: 'audio',
    title: (t) => t.config.audioSection,
    terms: (t) => [t.config.audioDeviceLabel, t.config.audioLabel],
  },
  {
    key: 'config.audio.system',
    panel: 'config',
    section: 'audio',
    requires: 'systemAudio',
    title: (t) => t.config.systemAudioSection,
    terms: (t) => [
      t.config.systemAudioLabel,
      t.config.systemAudioDeviceLabel,
      t.config.systemAudioTest,
    ],
  },
  // ── Réglages › Après la réunion ──
  {
    key: 'config.action-mail.send',
    panel: 'config',
    section: 'action-mail',
    title: (t) => t.configActions.mailCardTitle,
    terms: (t) => [t.configActions.recipientsTitle, t.configActions.subjectLabel],
  },
  {
    key: 'config.action-mail.tagRecipients',
    panel: 'config',
    section: 'action-mail',
    title: (t) => t.configActions.tagRecipientsTitle,
  },
  {
    key: 'config.action-mail.filename',
    panel: 'config',
    section: 'action-mail',
    title: (t) => t.configActions.filenameCardTitle,
    terms: (t) => [t.configActions.filenameLabel],
  },
  {
    key: 'config.action-mail.afterSummary',
    panel: 'config',
    section: 'action-mail',
    title: (t) => t.configActions.afterSummaryTitle,
    terms: (t) => [t.configActions.afterSummaryToggle],
  },
  {
    key: 'config.action-storage.folder',
    panel: 'config',
    section: 'action-storage',
    title: (t) => t.configActions.storageCardTitle,
    terms: (t) => [
      t.configActions.folderTitle,
      t.configActions.approvalLabel,
      t.configActions.tagSubfoldersLabel,
    ],
  },
  {
    key: 'config.action-storage.tagFolders',
    panel: 'config',
    section: 'action-storage',
    title: (t) => t.configActions.tagFoldersTitle,
  },
  {
    key: 'config.action-mybrain.send',
    panel: 'config',
    section: 'action-mybrain',
    title: (t) => t.configMyBrain.toggleTitle,
    terms: (t) => [t.configMyBrain.contentTitle],
  },
  {
    key: 'config.action-mybrain.recent',
    panel: 'config',
    section: 'action-mybrain',
    title: (t) => t.configMyBrain.recentTitle,
  },
  // ── Réglages › Mon compte › Accès MCP ──
  {
    key: 'config.mcp.create',
    panel: 'config',
    section: 'mcp',
    title: (t) => t.configMcp.createTitle,
    terms: (t) => [t.configMcp.nameLabel],
  },
  {
    key: 'config.mcp.tokens',
    panel: 'config',
    section: 'mcp',
    title: (t) => t.configMcp.tokensTitle,
  },
  // ── Réglages › Cet appareil, et le pied de colonne ──
  {
    key: 'config.import.file',
    panel: 'config',
    section: 'import',
    title: (t) => t.config.importSection,
    terms: (t) => [t.config.importCta],
  },
  {
    key: 'config.extension.install',
    panel: 'config',
    section: 'extension',
    title: (t) => t.config.extensionSection,
  },

  // ── Administration › Tableau de bord ──
  {
    key: 'admin.dashboard.issues',
    panel: 'admin',
    section: 'dashboard',
    title: (t) => t.adminDashboard.issuesTitle,
  },
  {
    key: 'admin.dashboard.activity',
    panel: 'admin',
    section: 'dashboard',
    title: (t) => t.adminDashboard.activityTitle,
  },
  // ── Administration › Modèles IA › Clés API : une pastille par fournisseur ──
  {
    key: 'admin.ai.providers',
    panel: 'admin',
    section: 'ai',
    title: (t) => t.adminAi.providersTitle,
  },
  ...['openai', 'mistral', 'speechmatics', 'assemblyai'].map((provider) => ({
    key: `admin.ai.${provider}`,
    panel: /** @type {'admin'} */ ('admin'),
    section: 'ai',
    title: (t) => t.adminAi.providers[provider],
    terms: (t) => [
      provider === 'openai'
        ? t.adminAi.keyTitle
        : t.adminAi.providerKeyLabel.replace('{provider}', t.adminAi.providers[provider]),
    ],
  })),
  // ── Administration : une page par sujet. Chacune porte son modèle — et
  //    « Comptes rendus » les templates, « Infographies » son moteur. Les
  //    termes d'avant (« Modèles », « tuile ») mènent toujours quelque part.
  {
    key: 'admin.summary.model',
    panel: 'admin',
    section: 'summary',
    title: (t) => t.adminAi.summaryTitle,
    terms: (t) => [t.adminAi.summaryLabel, t.adminAi.modelsTabLabel, t.adminAi.tileSummary],
  },
  {
    key: 'admin.summary.templates',
    panel: 'admin',
    section: 'summary',
    title: (t) => t.adminTemplates.tabLabel,
  },
  {
    key: 'admin.transcription.model',
    panel: 'admin',
    section: 'transcription',
    title: (t) => t.adminAi.modelTitle,
    terms: (t) => [t.adminAi.modelLabel, t.adminAi.modelsTabLabel],
  },
  {
    key: 'admin.infographic.toggle',
    panel: 'admin',
    section: 'infographic',
    title: (t) => t.adminAi.infographicTitle,
    terms: (t) => [t.adminAi.infographicToggleLabel, t.adminAi.infographicTileSub],
  },
  {
    key: 'admin.infographic.engine',
    panel: 'admin',
    section: 'infographic',
    title: (t) => t.adminAi.imageModelLabel,
    terms: (t) => [t.adminAi.infographicIllustratedLabel],
  },
  {
    key: 'admin.groups.credits',
    panel: 'admin',
    section: 'groups',
    title: (t) => t.myStats.creditsTabLabel,
  },
  // ── Administration › Après la réunion › Envoi et dépôt ──
  {
    key: 'admin.actions.preview',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.previewTitle,
  },
  {
    key: 'admin.actions.email',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.actionEmail,
    terms: (t) => [
      t.adminActions.maxRecipientsLabel,
      t.adminActions.allowSmtpExternalLabel,
      t.adminActions.subjectTemplateLabel,
      t.adminActions.tagRecipientsRuleTitle,
    ],
  },
  {
    key: 'admin.actions.storage',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.actionStorage,
    terms: (t) => [t.adminActions.folderLabel],
  },
  {
    key: 'admin.actions.download',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.actionDownload,
  },
  {
    key: 'admin.actions.account',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.providerCardTitle,
    terms: (t) => [
      t.adminActions.providerLabel,
      t.adminActions.providerGdrive,
      t.adminActions.providerSharepoint,
      t.adminActions.sharePointScopeLabel,
    ],
  },
  {
    key: 'admin.actions.naming',
    panel: 'admin',
    section: 'actions',
    title: (t) => t.adminActions.tileNaming,
    terms: (t) => [t.adminActions.filenameCardTitle, t.adminActions.filenameTemplateLabel],
  },
  // ── Administration › Pendant la réunion › Aide IA ──
  {
    key: 'admin.aihelp.access',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.accessTitle,
  },
  {
    key: 'admin.aihelp.domains',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.domainsTitle,
  },
  {
    key: 'admin.aihelp.wake',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.wakeTitle,
  },
  {
    key: 'admin.aihelp.pace',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.paceTitle,
  },
  {
    key: 'admin.aihelp.brain',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.brainTitle,
  },
  {
    key: 'admin.aihelp.test',
    panel: 'admin',
    section: 'aihelp',
    title: (t) => t.adminAiHelp.testTitle,
  },
  // ── Administration › Après la réunion › MyBrain ──
  {
    key: 'admin.mybrain.connection',
    panel: 'admin',
    section: 'mybrain',
    title: (t) => t.adminMyBrain.connectionTitle,
    terms: (t) => [t.adminMyBrain.urlLabel, t.adminMyBrain.keyLabel],
  },
  {
    key: 'admin.mybrain.policy',
    panel: 'admin',
    section: 'mybrain',
    title: (t) => t.adminMyBrain.policyTitle,
  },
  {
    key: 'admin.mybrain.content',
    panel: 'admin',
    section: 'mybrain',
    title: (t) => t.adminMyBrain.contentTitle,
  },
  // ── Administration › Après la réunion › Serveur MCP ──
  {
    key: 'admin.mcp.service',
    panel: 'admin',
    section: 'mcp',
    title: (t) => t.adminMcp.serviceTitle,
    terms: (t) => [t.adminMcp.enabledLabel, t.adminMcp.endpointLabel],
  },
  {
    key: 'admin.mcp.exposure',
    panel: 'admin',
    section: 'mcp',
    title: (t) => t.adminMcp.exposureTitle,
    terms: (t) => [t.adminMcp.summariesLabel, t.adminMcp.transcriptsLabel],
  },
  {
    key: 'admin.mcp.lifetime',
    panel: 'admin',
    section: 'mcp',
    title: (t) => t.adminMcp.lifetimeTitle,
  },
  {
    key: 'admin.mcp.tokens',
    panel: 'admin',
    section: 'mcp',
    title: (t) => t.adminMcp.tokensTitle,
  },
  // ── Administration › Organisation › Entreprise ──
  {
    key: 'admin.company.context',
    panel: 'admin',
    section: 'company',
    title: (t) => t.adminBranding.tileContext,
    terms: (t) => [t.adminOrgContext.title, t.adminOrgContext.label],
  },
  {
    key: 'admin.company.corrections',
    panel: 'admin',
    section: 'company',
    title: (t) => t.adminBranding.tileCorrections,
    terms: (t) => [t.adminTranscriptCorrections.title],
  },
  // ── Administration › Organisation › Marque & apparence ──
  {
    key: 'admin.branding.logo',
    panel: 'admin',
    section: 'branding',
    title: (t) => t.adminBranding.tileLogo,
  },
  {
    key: 'admin.branding.tagline',
    panel: 'admin',
    section: 'branding',
    title: (t) => t.adminBranding.tileTagline,
  },
  {
    key: 'admin.branding.colors',
    panel: 'admin',
    section: 'branding',
    title: (t) => t.adminBranding.tileColors,
    terms: (t) => [
      t.adminBranding.colorTitle,
      t.adminBranding.colorLabel,
      t.adminBranding.colorSecondaryLabel,
    ],
  },
  // ── Administration › Organisation › Authentification ──
  {
    key: 'admin.auth.modes',
    panel: 'admin',
    section: 'auth',
    title: (t) => t.adminAuth.loginModesTitle,
    terms: (t) => [t.adminAuth.modeOffer],
  },
  {
    key: 'admin.auth.password',
    panel: 'admin',
    section: 'auth',
    title: (t) => t.adminAuth.modeNames.password,
  },
  {
    key: 'admin.auth.google',
    panel: 'admin',
    section: 'auth',
    title: (t) => t.adminAuth.modeNames.google,
    terms: (t) => [
      t.adminAuth.googleTitle,
      t.adminAuth.clientId,
      t.adminAuth.clientSecret,
      t.adminAuth.redirectUri,
    ],
  },
  {
    key: 'admin.auth.entra',
    panel: 'admin',
    section: 'auth',
    title: (t) => t.adminAuth.modeNames.entra,
    terms: (t) => [
      t.adminAuth.entraTitle,
      t.adminAuth.entraDiscovery,
      t.adminAuth.clientId,
      t.adminAuth.clientSecret,
    ],
  },
  {
    key: 'admin.auth.domains',
    panel: 'admin',
    section: 'auth',
    title: (t) => t.adminAuth.domainsTitle,
  },
];

/**
 * @typedef {object} SearchResultEntry
 * @property {string} key
 * @property {'config'|'admin'} panel
 * @property {string} section
 * @property {string} sub          - '' : la page s'ouvre sur son premier onglet
 * @property {string} title
 * @property {string[]} path       - où c'est : intertitre ou rubrique, page, onglet
 * @property {string[]} keywords
 * @property {string[]} terms
 * @property {string} [href]       - entrée LIEN (« Aide ») : s'ouvre dans un nouvel onglet
 * @property {string} reveal       - texte à retrouver sur l'écran ; '' pour une page
 */

/**
 * @typedef {object} SearchContext
 * @property {{id: string, href?: string, action?: string}[]} configSections -
 *   les entrées de « Réglages » affichées (colonne enregistrée, ou
 *   visibleConfigSections() quand on cherche depuis l'administration) : c'est
 *   elle qui dit si « Aide IA », « MyBrain » ou « Extension Chrome » existent
 * @property {boolean} [admin]       - les pages de l'administration sont ouvertes à ce compte
 * @property {boolean} [password]    - le compte se connecte par mot de passe
 * @property {boolean} [systemAudio] - la carte « Son de l'ordinateur » existe (Firefox, Safari)
 */

/**
 * Toutes les entrées trouvables par CE compte, sur CET appareil, dans la
 * langue `t` — rien qui mène à une page ou à une carte absente : la page
 * retomberait sur sa page d'accueil, la carte ne s'allumerait pas.
 *
 * @param {object} t - textes de la langue courante (uiText)
 * @param {SearchContext} ctx
 * @returns {SearchResultEntry[]}
 */
export function buildSettingsIndex(t, ctx) {
  const keywordsOf = (key) =>
    (t.settingsSearch?.keywords?.[key] || '')
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean);
  const entry = (props) => ({
    sub: '',
    path: [],
    terms: [],
    reveal: '',
    ...props,
    keywords: keywordsOf(props.key),
  });

  const out = [];
  const visibleConfig = new Map((ctx.configSections || []).map((s) => [s.id, s]));
  const configById = new Map(CONFIG_SECTIONS.map((s) => [s.id, s]));
  const configPath = (id) => {
    const group = configById.get(id)?.group;
    return group ? [t.config[group]] : [];
  };
  const configLabel = (id) => configById.get(id).label(t);

  // ── Réglages : pages et liens ──
  for (const [id, shown] of visibleConfig) {
    const section = configById.get(id);
    // Un GESTE (« Se déconnecter ») n'est pas un réglage qu'on cherche.
    if (!section || shown.action) continue;
    out.push(
      entry({
        key: `config.${id}`,
        panel: 'config',
        section: id,
        title: section.label(t),
        path: configPath(id),
        ...(shown.href ? { href: shown.href } : {}),
      }),
    );
  }

  // ── Administration : pages ──
  const adminById = new Map(ADMIN_SECTIONS.map((s) => [s.id, s]));
  const adminPath = (id) => {
    const rubric = adminById.get(id)?.rubric;
    return rubric ? [ADMIN_RUBRICS[rubric].label(t)] : [];
  };
  if (ctx.admin) {
    for (const section of ADMIN_SECTIONS) {
      out.push(
        entry({
          key: `admin.${section.id}`,
          panel: 'admin',
          section: section.id,
          title: section.label(t),
          path: adminPath(section.id),
        }),
      );
    }
  }

  // ── Les réglages d'une page ──
  for (const setting of SETTING_ENTRIES) {
    if (setting.panel === 'admin' && !ctx.admin) continue;
    if (setting.panel === 'config') {
      if (!visibleConfig.has(setting.section)) continue;
      if (setting.requires && !ctx[setting.requires]) continue;
    }
    const title = setting.title(t);
    const page =
      setting.panel === 'config'
        ? [...configPath(setting.section), configLabel(setting.section)]
        : [...adminPath(setting.section), adminById.get(setting.section).label(t)];
    out.push(
      entry({
        key: setting.key,
        panel: setting.panel,
        section: setting.section,
        sub: setting.sub || '',
        title,
        path: page,
        terms: (setting.terms?.(t) || []).filter(Boolean),
        reveal: title,
      }),
    );
  }

  // Une carte qui porte le nom de sa page ou de son onglet (« Entreposer »)
  // ne fait pas une seconde ligne au même titre : la page la reprend — ses
  // mots, et le titre à allumer.
  const merged = [];
  const byPlace = new Map();
  for (const item of out) {
    const place = [item.panel, item.section, item.sub, normalizeSearchText(item.title)].join('|');
    const first = byPlace.get(place);
    if (!first) {
      byPlace.set(place, item);
      merged.push(item);
      continue;
    }
    first.terms = [...first.terms, ...item.terms];
    first.keywords = [...first.keywords, ...item.keywords];
    first.reveal = first.reveal || item.reveal;
  }
  return merged;
}
