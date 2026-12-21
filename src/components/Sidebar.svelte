<script>
  import { tick } from 'svelte';
  import { uiText, currentLanguageStore } from '../store.js';
  import { auth } from '../stores/auth.js';
  import { activePanel, panelNav, selectPanelSection, soloPage } from '../stores/panels.js';
  import CreditAvatar from './ui/CreditAvatar.svelte';
  import AccountActions from './AccountActions.svelte';
  import SidebarMeetings from './SidebarMeetings.svelte';
  import WhatsNewBadge from './WhatsNewBadge.svelte';
  import ConfigAlertDot from './ui/ConfigAlertDot.svelte';
  import { configChecks, refreshConfigChecks } from '../stores/configChecks.js';
  import { quota, quotaNow } from '../stores/quota.js';
  import { formatMinutes, periodMonths } from '../utils/quotaFormat.js';
  import { summaryAlert, mergeAlerts } from '../utils/configAlerts.js';
  import { accountView } from '../utils/userIdentity.js';
  import {
    isRecordingStore as isRecording,
    isPausedStore as isPaused,
  } from '../stores/recording.js';
  import logoUrl from '../logo.webp';
  // Apparence réglée dans l'administration : logo et phrase d'accueil
  // personnalisés — les valeurs intégrées restent le repli.
  import { branding, brandingTagline } from '../stores/branding.js';
  import IconSidebarToggle from '~icons/solar/sidebar-minimalistic-linear';
  import IconSearch from '~icons/solar/magnifer-linear';
  import IconChevronLeft from '~icons/solar/alt-arrow-left-linear';
  import IconChevronDown from '~icons/solar/alt-arrow-down-linear';
  import IconHome from '~icons/solar/home-2-linear';
  import IconMeetings from '~icons/solar/history-linear';
  // Mêmes icônes que les pages des réglages (SettingsPanel) qu'elles ouvrent.
  import IconTag from '~icons/solar/tag-linear';
  import IconTemplates from '~icons/solar/clipboard-list-linear';
  import IconExternal from '~icons/solar/square-arrow-right-up-linear';
  import { isDrawerWidth } from '../stores/sidebar.js';
  import SettingsSearchField from './settings/SettingsSearchField.svelte';
  import SettingsSearchResults from './settings/SettingsSearchResults.svelte';
  import { settingsQuery } from '../stores/settingsSearch.js';
  import { fill } from '../utils/i18nFormat.js';
  export let onNewMeeting = () => {};
  export let onGoToLive = () => {};
  /** Une ligne de « Mes réunions » : App ouvre la réunion (ou revient au direct). */
  export let onOpenMeeting = (_meetingId) => {};
  export let screen = 'welcome';
  export let isOpen = true;
  export let onToggle = () => {};
  // Aiguillage unique des gestes de la colonne : 'config' | 'admin' (les deux
  // boutons de la carte du compte), 'tags', 'home', 'welcome', 'logout'.
  export let onMenuAction = (_id) => {};
  // Dérivés du store auth (plus de props) : rôle admin lu du serveur, nom,
  // initiales, photo et fournisseur de connexion (utils/userIdentity.js — la
  // même lecture que la barre d'app mobile et la carte du compte).
  $: me = accountView($auth.user, $uiText.account.signedInWith);
  $: isAdminUser = me.isAdmin;
  $: userName = me.name;

  // ── Pastilles de configuration ──────────────────────────────────────────
  // Relues à chaque changement de compte ou de rôle, et à chaque ouverture ou
  // fermeture d'un panneau : c'est là qu'on vient de corriger quelque chose.
  // La Sidebar s'en charge parce qu'elle est montée partout et lit déjà les
  // deux (App.svelte, plafonné, ne peut pas grossir). Le serveur mémorise ses
  // vérifications : relire ne coûte presque rien.
  $: checksKey = $auth.user?.email ? `${$auth.user.email}|${isAdminUser}` : '';
  $: checksTrigger = checksKey && `${checksKey}|${$activePanel || ''}`;
  $: if (checksTrigger) refreshConfigChecks({ admin: isAdminUser });
  $: checkTexts = $uiText.configChecks;
  // « Réglages » et « Admin » : un récapitulatif du périmètre que chacun ouvre.
  $: configAlert = summaryAlert($configChecks.account, checkTexts, {
    title: checkTexts.configTitle,
  });
  $: adminAlert = isAdminUser
    ? summaryAlert($configChecks.organization, checkTexts, { title: checkTexts.adminTitle })
    : null;

  // ── Carte du compte ─────────────────────────────────────────────────────
  // Sous le nom, ce qu'il reste du crédit de temps du mois — la carte « Temps
  // de réunion » qui occupait le bas de la colonne s'y est résumée, l'anneau
  // de l'avatar la dessine. Le reste seul : avec le mois, la ligne se coupait
  // dès la largeur par défaut ; le mois est dans l'infobulle, le détail dans
  // « Usage & crédits ». Sans quota, l'adresse : la carte dit au moins QUEL
  // compte est ouvert.
  $: quotaTexts = $uiText.quota;
  $: quotaMonths = periodMonths($quota.period, $currentLanguageStore);
  $: creditOut = $quotaNow.limited && $quotaNow.tone === 'out';
  $: capsuleLine = !$quotaNow.limited
    ? me.email || ''
    : creditOut
      ? quotaTexts.blockedShort
      : fill($uiText.account.capsuleRemaining, {
          remaining: formatMinutes($quotaNow.remainingMinutes, quotaTexts),
        });
  // L'infobulle garde ce que disait la carte : le groupe qui donne le quota,
  // et le renouvellement.
  $: capsuleTitle = $quotaNow.limited
    ? [
        `${capsuleLine}.`,
        $quota.demo
          ? fill(quotaTexts.demoHint, { limit: formatMinutes($quota.limitMinutes, quotaTexts) })
          : $quota.group
            ? fill(quotaTexts.groupHint, {
                group: $quota.group.name,
                limit: formatMinutes($quota.limitMinutes, quotaTexts),
              })
            : '',
        $quota.demo ? '' : fill(quotaTexts.renewal, { month: quotaMonths.renewal }),
      ]
        .filter(Boolean)
        .join(' ')
    : $uiText.account.openUsage;
  // La carte mène au détail, « Usage & crédits ». Son nom dit qui, ce qui
  // reste et où elle mène : colonne repliée, le texte visible disparaît.
  $: capsuleName = [userName ?? $uiText.account.guest, $quotaNow.limited && capsuleLine]
    .concat($uiText.account.openUsage)
    .filter(Boolean)
    .join('. ');

  // Resize state
  const SIDEBAR_WIDTH_KEY = 'mybrief_sidebar_width';
  const MIN_W = 220;
  const MAX_W = 480;
  let sidebarWidth = (() => {
    try {
      const v = parseInt(localStorage.getItem(SIDEBAR_WIDTH_KEY) || '', 10);
      if (Number.isFinite(v) && v >= MIN_W && v <= MAX_W) return v;
    } catch {}
    return 280;
  })();
  let resizing = false;

  function startResize(e) {
    e.preventDefault();
    resizing = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onResize);
    window.addEventListener('mouseup', endResize);
  }

  function onResize(e) {
    if (!resizing) return;
    const w = Math.min(MAX_W, Math.max(MIN_W, e.clientX));
    sidebarWidth = w;
  }

  function endResize() {
    if (!resizing) return;
    resizing = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    window.removeEventListener('mousemove', onResize);
    window.removeEventListener('mouseup', endResize);
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth));
    } catch {}
  }

  /**
   * Geste de la colonne (boutons de la carte du compte, « Se déconnecter ») :
   * c'est App qui aiguille. Plus de popover derrière le nom : l'identité, la
   * langue et le mot de passe sont la page « Mon profil » des réglages, la
   * sortie ferme leur colonne.
   */
  function menuAction(id) {
    onMenuAction(id);
  }

  // ── Mode réglages ─────────────────────────────────────────────────────────
  // Un panneau à sections est ouvert (« Réglages », Administration) :
  // ses sections s'affichent ICI, à la place de l'historique — une seule
  // colonne de navigation, au même endroit quel que soit l'écran. « Nouvelle
  // réunion » et la ligne profil restent visibles : en sortir ne demande pas
  // de savoir où l'on est. Le panneau enregistre sa liste dans
  // stores/panels.js ; la garde sur `owner` couvre la transition config ⇄
  // admin, où l'ancien panneau n'est pas encore démonté.
  $: settingsNav =
    $activePanel && $panelNav.owner === $activePanel && !$soloPage ? $panelNav : null;
  // Les entrées LIEN (« Aide ») et GESTE (« Se déconnecter ») sortent de la
  // liste d'onglets : ni l'un ni l'autre n'est un onglet, et un lecteur
  // d'écran en compterait de trop. Leur intertitre suit la même règle, en
  // reprenant là où les onglets s'arrêtent ; sans groupe, un filet les sépare.
  $: navSections = settingsNav
    ? settingsNav.items.filter((item) => !item.href && !item.action)
    : [];
  $: navExtras = settingsNav ? settingsNav.items.filter((item) => item.href || item.action) : [];
  $: navExtraGroups = navExtras.map((entry, i) => {
    const prev = i ? navExtras[i - 1] : navSections[navSections.length - 1];
    return entry.group && entry.group !== prev?.group ? entry.group : '';
  });

  // Sections rangées par groupe, dans l'ordre de la liste — un groupe s'ouvre
  // quand la valeur CHANGE (cf. stores/panels.js). Deux rendus pour la même
  // structure : des intertitres (Réglages), ou des RUBRIQUES qu'on replie
  // (Administration, `collapsible`) — son icône sur la rubrique, ses pages en
  // retrait dessous, comme dans MIA.
  $: navCollapsible = !!settingsNav?.collapsible;
  // Rubriques FIXES (`fixed`) : même dessin — l'icône sur la rubrique, ses pages
  // sous un trait — mais rien ne se replie. Replier une rubrique cache des
  // pages ; l'Administration les montre toutes, comme « Réglages ».
  $: navFixed = navCollapsible && !!settingsNav?.fixed;
  $: navGroups = navSections.reduce((groups, item) => {
    const key = item.groupId || item.group || '';
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, label: item.group || '', icon: item.groupIcon, items: [item] });
    return groups;
  }, []);
  // Une section SANS groupe en fin de liste (« Outils » des réglages) descend
  // en pied de colonne : le filet passe au-dessus d'elle, et les liens la
  // suivent sans rupture. Sous « Ma bibliothèque » sans rien pour l'en
  // détacher, elle aurait eu l'air d'en faire partie.
  $: navFoot = !navCollapsible && navGroups.length > 1 && !navGroups[navGroups.length - 1].key;
  // Rubrique repliée : sa pastille réunit celles de ses pages, qu'on ne voit
  // plus. Dépliée, chaque page porte la sienne — la doubler ferait du bruit.
  $: navGroupAlerts = Object.fromEntries(
    navGroups.map((group) => [group.key, mergeAlerts(group.items.map((item) => item.alert))]),
  );

  // Le pli est mémorisé par appareil : on replie ce dont on ne se sert pas.
  const NAV_FOLDS_KEY = 'mybrief_nav_folds';
  let foldedRubrics = (() => {
    try {
      const stored = JSON.parse(localStorage.getItem(NAV_FOLDS_KEY) || '[]');
      return new Set(Array.isArray(stored) ? stored : []);
    } catch {
      return new Set();
    }
  })();
  function setFolds(next) {
    foldedRubrics = next;
    try {
      localStorage.setItem(NAV_FOLDS_KEY, JSON.stringify([...next]));
    } catch {}
  }
  function toggleRubric(key) {
    const next = new Set(foldedRubrics);
    if (!next.delete(key)) next.add(key);
    setFolds(next);
  }
  // Arriver sur une page déplie SA rubrique (ouverture du panneau, lien d'un
  // autre écran, pastille) : la page affichée ne peut pas être introuvable
  // dans la colonne. Une fois sur la page, la replier reste permis — d'où la
  // mémoire de la dernière page dépliée, sans laquelle le pli se rouvrirait
  // sous le doigt.
  let unfoldedFor = '';
  $: if (!navCollapsible) unfoldedFor = '';
  $: if (navCollapsible && !navFixed && settingsNav.active !== unfoldedFor) {
    unfoldedFor = settingsNav.active;
    const rubric = navGroups.find((group) => group.items.some((item) => item.id === unfoldedFor));
    if (rubric && foldedRubrics.has(rubric.key)) {
      const next = new Set(foldedRubrics);
      next.delete(rubric.key);
      setFolds(next);
    }
  }

  function pickSection(id) {
    selectPanelSection(id);
    // Tiroir (téléphone, tablette) : la section choisie s'affiche DERRIÈRE —
    // même règle que l'historique et le menu profil, il se referme.
    if (isDrawerWidth(window.innerWidth) && isOpen) onToggle();
  }

  // ── Recherche dans les réglages ──────────────────────────────────────────
  // En mode réglages, la pilule sous « Nouvelle réunion » cherche un réglage
  // au lieu d'une réunion, et ses résultats prennent la place des sections
  // (stores/settingsSearch.js). Ctrl K (⌘ K) y mène de partout : il ouvre
  // « Réglages » au besoin, et déplie le rail replié.
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const searchShortcut = isMac ? '⌘ K' : 'Ctrl K';
  let settingsField;
  let wantSearchFocus = false;
  $: if (wantSearchFocus && settingsField && settingsNav && isOpen) {
    wantSearchFocus = false;
    tick().then(() => settingsField?.focus());
  }
  function openSettingsSearch() {
    if (!isOpen) onToggle();
    wantSearchFocus = true;
  }
  async function onSearchShortcut(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (event.key?.toLowerCase() !== 'k' || event.defaultPrevented) return;
    event.preventDefault();
    if (!settingsNav) {
      // App referme le tiroir en ouvrant un panneau : on attend qu'il l'ait
      // fait (isOpen à jour) avant de le rouvrir sur la recherche.
      onMenuAction('config');
      await tick();
    }
    openSettingsSearch();
  }
  /** Un résultat choisi : dans le tiroir, la page s'affiche derrière. */
  function afterSettingPick() {
    if (isDrawerWidth(window.innerWidth) && isOpen) onToggle();
  }

  /** Retour à l'écran principal (ferme le panneau ouvert côté App). Le tiroir,
   *  c'est App qui le referme, comme pour toute action du menu : le refermer
   *  aussi ICI le rouvrait — `isOpen` n'est pas encore à jour dans ce tick, et
   *  onToggle inversait la fermeture qu'App venait de faire. */
  function goHome() {
    onMenuAction('home');
  }
  /** Logo : l'écran d'accueil lui-même — App referme aussi la réunion affichée
   *  (jamais celle qui enregistre). Même règle de tiroir que goHome. */
  function goWelcome() {
    onMenuAction('welcome');
  }

  // ── Navigation (hors réglages) ───────────────────────────────────────────
  // « Accueil », puis la liste « Mes réunions » (SidebarMeetings) : un clic
  // ouvre la réunion à droite, la liste reste. Elle se replie pendant un
  // enregistrement — c'est ce qui en faisait « le fouillis » quand elle
  // s'affichait partout. Rail replié : son icône déplie la colonne sur la
  // recherche.
  $: homeActive = screen === 'welcome' && !$activePanel;
  let meetingsList;
  let wantMeetingsSearch = false;
  $: if (wantMeetingsSearch && meetingsList && isOpen) {
    wantMeetingsSearch = false;
    tick().then(() => meetingsList?.focusSearch());
  }
  function openMeetingsSearch() {
    if (!isOpen) onToggle();
    wantMeetingsSearch = true;
  }
  // « Ma bibliothèque » : « Mes tags » et « Mes templates » à un clic, sans
  // passer par « Réglages » — deux tuiles nommées sous « Accueil », que l'on
  // réduit en deux carrés au bout de sa ligne quand on veut toute la hauteur
  // pour la liste (le patron des « Espaces » du volet de MIA). Les carrés
  // seuls, d'abord livrés, ne disaient pas ce qu'ils ouvraient. Ce sont des
  // pages des réglages, ouvertes SEULES (stores/panels.js `soloPage`) : la
  // colonne reste, la tuile de la page ouverte s'allume.
  $: libraryLinks = [
    { id: 'tags', label: $uiText.buttons.myTags, icon: IconTag },
    { id: 'templates', label: $uiText.buttons.myTemplates, icon: IconTemplates },
  ];
  // Réduite ou non : un choix d'habitude, gardé sur l'appareil comme la
  // largeur de la colonne.
  const LIBRARY_KEY = 'mybrief_sidebar_library';
  let libraryFolded = false;
  try {
    libraryFolded = localStorage.getItem(LIBRARY_KEY) === 'folded';
  } catch {}
  let libraryFoldButton;
  let libraryUnfoldButton;
  async function toggleLibrary() {
    libraryFolded = !libraryFolded;
    try {
      localStorage.setItem(LIBRARY_KEY, libraryFolded ? 'folded' : 'open');
    } catch {}
    // Le bouton cliqué vient de disparaître : le focus passe à son pendant.
    await tick();
    (libraryFolded ? libraryUnfoldButton : libraryFoldButton)?.focus();
  }
</script>

<aside
  class="sb"
  class:sb-closed={!isOpen}
  class:sb-resizing={resizing}
  style={isOpen ? `width:${sidebarWidth}px; --sb-open-w:${sidebarWidth}px` : ''}
>
  <!-- Brand header : logo + wordmark (copié du Side Container Figma).
       Le bloc est CLIQUABLE : retour à l'écran d'accueil (panneau de réglages
       et réunion affichée refermés) — même réflexe que sur n'importe quel site. -->
  <div class="sb-header">
    <button
      class="sb-home-btn"
      on:click={goWelcome}
      title={$uiText.sidebar.backHome}
      aria-label={$uiText.sidebar.backHome}
    >
      <img src={$branding.logo || logoUrl} alt="MyBrief" class="sb-logo" />
      <span class="sb-brand">
        <span class="sb-wordmark">MyBrief</span>
        <span class="sb-subtitle"
          >{brandingTagline($branding, $currentLanguageStore) || $uiText.sidebar.tagline}</span
        >
      </span>
    </button>
    <button
      class="sb-archive-btn"
      title={isOpen ? $uiText.buttons.close : $uiText.buttons.open}
      aria-label={isOpen ? $uiText.buttons.close : $uiText.buttons.open}
      on:click={onToggle}
    >
      <IconSidebarToggle width="18" height="18" />
    </button>
  </div>

  <!-- Nouvelle Réunion + Search : deux pills connectées (Side Inner Container).
       Mode réglages : la recherche fouille les réglages au lieu de
       l'historique — même place, même geste. -->
  <div class="sb-pillstack">
    {#if screen !== 'recording'}
      <button class="sb-new-btn" on:click={onNewMeeting}>
        <span class="sb-new-icon">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M6 1.5v9M1.5 6h9"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <span class="sb-new-label">{$uiText.sidebar.newMeeting}</span>
      </button>
    {/if}
    {#if settingsNav}
      <SettingsSearchField
        bind:this={settingsField}
        idPrefix="sb-settings-search"
        shortcut={searchShortcut}
        onPicked={afterSettingPick}
      />
    {/if}
  </div>

  <!-- Active meeting pill — visible only when a meeting is actually in progress -->
  {#if $isRecording || $isPaused}
    <div class="sb-active-wrap">
      <button
        class="sb-active-pill"
        on:click={onGoToLive}
        aria-label={$uiText.ariaLabels.goToLiveTranscription}
      >
        <span class="sb-active-name"
          >{userName
            ? $uiText.sidebar.meetingOf.replace('{name}', userName)
            : $uiText.sidebar.liveLabel}</span
        >
        <div class="sb-live-dot" aria-label={$uiText.ariaLabels.recordingInProgress}></div>
      </button>
    </div>
  {/if}

  {#if settingsNav}
    <!-- Sections du panneau ouvert — la colonne troque l'historique contre le
         menu des réglages. Rail replié : icônes seules, libellés en title. -->
    <nav class="sb-nav" aria-label={settingsNav.title}>
      <!-- Sortie EXPLICITE en tête de colonne : revenir à l'historique et à la
           transcription sans chercher le bouton fermer du panneau. Un lien
           court au-dessus du titre (« ‹ Accueil ») plutôt qu'un gros bouton
           orange : il se lit comme un fil d'Ariane, et rend 50 px aux
           sections. Rail replié : la maison seule. -->
      <button
        class="sb-nav-back"
        title={$uiText.sidebar.backHome}
        aria-label={$uiText.sidebar.backHome}
        on:click={goHome}
      >
        <IconChevronLeft width="13" height="13" class="sb-nav-back-chevron" aria-hidden="true" />
        <IconHome width="18" height="18" class="sb-nav-back-home" aria-hidden="true" />
        <span class="sb-nav-label">{$uiText.sidebar.home}</span>
      </button>
      <div class="sb-nav-head">{settingsNav.title}</div>
      <!-- Rail replié : la pilule de recherche est masquée, une loupe la
           remplace — elle déplie la colonne et donne le focus au champ. -->
      <button
        class="sb-nav-item sb-nav-search"
        title="{$uiText.settingsSearch.open} ({searchShortcut})"
        aria-label={$uiText.settingsSearch.open}
        on:click={openSettingsSearch}
      >
        <span class="sb-nav-icon" aria-hidden="true">
          <IconSearch width="16" height="16" />
        </span>
      </button>
      {#if isOpen && $settingsQuery.trim()}
        <!-- Une recherche en cours : ses résultats à la place des sections
             (pas sur le rail replié, trop étroit : les icônes y restent). -->
        <SettingsSearchResults idPrefix="sb-settings-search" onPicked={afterSettingPick} />
      {:else}
        <!-- Réglages : une liste d'onglets sous des intertitres. Administration
           (`collapsible`) : des rubriques qu'on replie — plus une liste
           d'onglets au sens de l'ARIA (un bouton de rubrique n'est pas un
           onglet), la page ouverte se dit par `aria-current`. -->
        <div
          class="sb-nav-items"
          role={navCollapsible ? undefined : 'tablist'}
          aria-orientation={navCollapsible ? undefined : 'vertical'}
          aria-label={navCollapsible ? undefined : settingsNav.title}
        >
          {#each navGroups as group, groupIndex (group.key)}
            <!-- Une entrée SANS rubrique (le tableau de bord de l'administration)
               reste une entrée simple, avec son icône, au-dessus des rubriques. -->
            {@const rubric = navCollapsible && !!group.key}
            {@const folded = rubric && !navFixed && foldedRubrics.has(group.key)}
            {#if rubric && navFixed}
              <div class="sb-nav-rubric sb-nav-rubric-fixed">
                <span class="sb-nav-icon" aria-hidden="true">
                  <svelte:component this={group.icon} width="16" height="16" />
                </span>
                <span class="sb-nav-label">{group.label}</span>
              </div>
            {:else if rubric}
              <button
                class="sb-nav-rubric"
                aria-expanded={!folded}
                aria-controls="sb-rubric-{group.key}"
                on:click={() => toggleRubric(group.key)}
              >
                <span class="sb-nav-icon" aria-hidden="true">
                  <svelte:component this={group.icon} width="16" height="16" />
                </span>
                <span class="sb-nav-label">{group.label}</span>
                {#if folded && navGroupAlerts[group.key]}
                  <ConfigAlertDot
                    level={navGroupAlerts[group.key].level}
                    items={navGroupAlerts[group.key].items}
                  />
                {/if}
                <IconChevronDown width="13" height="13" class="sb-nav-chevron" aria-hidden="true" />
              </button>
            {:else if group.label}
              <!-- Intertitre à chaque CHANGEMENT de groupe : l'ordre des entrées
                 reste la seule source de vérité, aucun groupe ne peut être
                 vide ni orphelin. -->
              <div class="sb-nav-group">{group.label}</div>
            {:else if navFoot && groupIndex === navGroups.length - 1}
              <!-- Pied de colonne : le filet, puis la section sans groupe. -->
              <div class="sb-nav-rule" role="presentation"></div>
            {/if}
            <!-- `role="none"` hors rubriques : l'enveloppe ne s'interpose pas
               entre la liste d'onglets et ses onglets. -->
            <div
              id={rubric ? `sb-rubric-${group.key}` : undefined}
              class="sb-nav-sub"
              class:sb-nav-sub-rubric={rubric}
              class:sb-nav-sub-folded={folded}
              class:sb-nav-sub-fixed={rubric && navFixed}
              role={rubric ? 'group' : 'none'}
              aria-label={rubric ? group.label : undefined}
            >
              {#each group.items as item (item.id)}
                <button
                  class="sb-nav-item"
                  class:sb-nav-item-active={settingsNav.active === item.id}
                  class:sb-nav-item-alert={!!item.alert}
                  role={navCollapsible ? undefined : 'tab'}
                  aria-selected={navCollapsible ? undefined : settingsNav.active === item.id}
                  aria-current={navCollapsible && settingsNav.active === item.id
                    ? 'page'
                    : undefined}
                  title={item.alert ? undefined : item.label}
                  on:click={() => pickSection(item.id)}
                >
                  <span class="sb-nav-icon" aria-hidden="true">
                    <svelte:component this={item.icon} width="16" height="16" />
                  </span>
                  <span class="sb-nav-text">
                    <span class="sb-nav-label">{item.label}</span>
                    <!-- Écran tactile, pas de survol pour ouvrir la bulle : la
                       phrase la plus grave s'écrit sous le libellé. Masquée
                       aux lecteurs d'écran, qui l'ont déjà en description. -->
                    {#if item.alert}
                      <span class="sb-nav-alert-text" aria-hidden="true"
                        >{item.alert.items[0].text}</span
                      >
                    {/if}
                  </span>
                  {#if item.alert}
                    <!-- Rail replié : plus de libellé à l'écran, la bulle le porte. -->
                    <ConfigAlertDot
                      level={item.alert.level}
                      items={item.alert.items}
                      title={isOpen ? '' : item.label}
                      placement={isOpen ? 'inline' : 'corner'}
                    />
                  {/if}
                </button>
              {/each}
            </div>
          {/each}
        </div>
        {#if navExtras.length}
          <!-- Liens (nouvel onglet) et gestes (« Se déconnecter »), hors de la
             liste d'onglets. Sans groupe, un filet les sépare des sections. -->
          <div
            class="sb-nav-items sb-nav-links"
            class:sb-nav-links-ruled={!navExtras[0].group && !navFoot}
          >
            {#each navExtras as entry, i (entry.id)}
              {#if navExtraGroups[i]}
                <div class="sb-nav-group">{navExtraGroups[i]}</div>
              {/if}
              {#if entry.href}
                <a
                  class="sb-nav-item sb-nav-link"
                  href={entry.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={entry.label}
                  aria-label="{entry.label} ({$uiText.ariaLabels.newTab})"
                >
                  <span class="sb-nav-icon" aria-hidden="true">
                    <svelte:component this={entry.icon} width="16" height="16" />
                  </span>
                  <span class="sb-nav-label">{entry.label}</span>
                  <span class="sb-nav-ext" aria-hidden="true">
                    <IconExternal width="13" height="13" />
                  </span>
                </a>
              {:else}
                <button
                  class="sb-nav-item"
                  class:sb-nav-danger={entry.danger}
                  title={entry.label}
                  aria-label={entry.label}
                  on:click={() => menuAction(entry.action)}
                >
                  <span class="sb-nav-icon" aria-hidden="true">
                    <svelte:component this={entry.icon} width="16" height="16" />
                  </span>
                  <span class="sb-nav-label">{entry.label}</span>
                </button>
              {/if}
            {/each}
          </div>
        {/if}
      {/if}
    </nav>
  {:else}
    <!-- Hors réglages : « Accueil », « Ma bibliothèque » (deux tuiles, ou
         deux carrés sur la ligne d'« Accueil » une fois réduite), puis la
         liste des réunions. Rail replié : une icône par entrée, « Mes
         réunions » déplie la colonne sur la recherche. -->
    <nav class="sb-nav sb-main-nav" aria-label={$uiText.sidebar.navLabel}>
      <div class="sb-nav-items">
        <div class="sb-home-row">
          <button
            class="sb-nav-item"
            class:sb-nav-item-active={homeActive}
            aria-current={homeActive ? 'page' : undefined}
            title={$uiText.sidebar.home}
            on:click={goWelcome}
          >
            <span class="sb-nav-icon" aria-hidden="true"><IconHome width="16" height="16" /></span>
            <span class="sb-nav-label">{$uiText.sidebar.home}</span>
          </button>
          {#if isOpen && libraryFolded}
            {#each libraryLinks as link (link.id)}
              <button
                type="button"
                class="sb-square"
                class:sb-square-on={$soloPage === link.id}
                aria-label={link.label}
                aria-current={$soloPage === link.id ? 'page' : undefined}
                title={link.label}
                on:click={() => menuAction(link.id)}
              >
                <svelte:component this={link.icon} width="17" height="17" aria-hidden="true" />
              </button>
            {/each}
            <button
              bind:this={libraryUnfoldButton}
              type="button"
              class="sb-lib-open"
              aria-expanded="false"
              aria-label={$uiText.sidebar.libraryUnfold}
              title={$uiText.sidebar.libraryUnfold}
              on:click={toggleLibrary}
            >
              <IconChevronDown width="13" height="13" aria-hidden="true" />
            </button>
          {/if}
        </div>
        {#if isOpen && !libraryFolded}
          <div class="sb-lib">
            <button
              bind:this={libraryFoldButton}
              type="button"
              class="sb-lib-head"
              aria-expanded="true"
              title={$uiText.sidebar.libraryFold}
              on:click={toggleLibrary}
            >
              <span>{$uiText.config.groupLibrary}</span>
              <IconChevronDown width="13" height="13" aria-hidden="true" />
            </button>
            <div class="sb-lib-grid">
              {#each libraryLinks as link (link.id)}
                <button
                  type="button"
                  class="sb-tile"
                  class:sb-tile-on={$soloPage === link.id}
                  aria-current={$soloPage === link.id ? 'page' : undefined}
                  on:click={() => menuAction(link.id)}
                >
                  <span class="sb-tile-icon" aria-hidden="true"
                    ><svelte:component this={link.icon} width="16" height="16" /></span
                  >
                  <span class="sb-tile-label">{link.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}
        {#if !isOpen}
          <button
            class="sb-nav-item"
            title={$uiText.sidebar.meetings}
            on:click={openMeetingsSearch}
          >
            <span class="sb-nav-icon" aria-hidden="true"
              ><IconMeetings width="16" height="16" /></span
            >
            <span class="sb-nav-label">{$uiText.sidebar.meetings}</span>
          </button>
          {#each libraryLinks as link (link.id)}
            <button
              class="sb-nav-item"
              class:sb-nav-item-active={$soloPage === link.id}
              aria-current={$soloPage === link.id ? 'page' : undefined}
              title={link.label}
              on:click={() => menuAction(link.id)}
            >
              <span class="sb-nav-icon" aria-hidden="true"
                ><svelte:component this={link.icon} width="16" height="16" /></span
              >
              <span class="sb-nav-label">{link.label}</span>
            </button>
          {/each}
        {/if}
      </div>
      {#if isOpen}
        <SidebarMeetings
          bind:this={meetingsList}
          onOpen={onOpenMeeting}
          folded={$isRecording || $isPaused}
        />
      {/if}
    </nav>
  {/if}

  <!-- Carte du compte (bas de la colonne) : l'avatar cerclé du crédit de
       temps et son étiquette, le nom, ce qu'il reste du mois — puis les deux
       boutons qui mènent aux deux espaces, « Réglages » et « Admin »
       (AccountActions). L'avatar et le nom mènent au détail du crédit,
       « Usage & crédits » : on clique là où on lit ce qui reste. Ce que la
       carte déroulait autrefois (identité, langue, mot de passe) est devenu
       des pages des réglages. Sur
       téléphone (≤ 768 px), masquée : la barre d'app (MobileAppBar) porte
       l'avatar et les mêmes boutons, le tiroir ne garde que la navigation. -->
  <div class="sb-user">
    <button
      type="button"
      class="sb-user-details"
      title={capsuleTitle}
      aria-label={capsuleName}
      on:click={() => menuAction('stats')}
    >
      <CreditAvatar
        initials={me.initials}
        picture={me.picture}
        provider={me.provider}
        title={me.providerLabel}
        size={32}
      />
      <span class="sb-user-text">
        <span class="sb-user-name">{userName ?? $uiText.account.guest}</span>
        {#if capsuleLine}
          <span class="sb-user-line" class:sb-user-line-out={creditOut}>{capsuleLine}</span>
        {/if}
      </span>
    </button>
    <AccountActions onAction={menuAction} {configAlert} {adminAlert} compact={!isOpen} />
  </div>

  <!-- « Quoi de neuf ? » et le numéro de version, sur téléphone seulement, à
       la place de la ligne de compte (masquée) : le badge du coin y recouvrait
       « Terminer » et les boutons du bas. WhatsNewBadge masque l'un ou l'autre
       selon la largeur. -->
  <WhatsNewBadge placement="drawer" />

  {#if isOpen}
    <div
      class="sb-resize-handle"
      on:mousedown={startResize}
      on:dblclick={() => {
        sidebarWidth = 280;
        try {
          localStorage.setItem(SIDEBAR_WIDTH_KEY, '280');
        } catch {}
      }}
      role="separator"
      aria-orientation="vertical"
      aria-label={$uiText.sidebar.resizeLabel}
      title={$uiText.sidebar.resizeHint}
    ></div>
  {/if}
</aside>

<svelte:window on:keydown={onSearchShortcut} />

<style>
  .sb {
    width: 280px;
    flex-shrink: 0;
    height: 100vh;
    /* 100dvh : sinon la barre d'adresse mobile recouvre la ligne user
       (profil, langue, réglages) en bas du drawer. */
    height: 100dvh;
    background: var(--mb-bg-app);
    border-right: 1px solid var(--mb-border-card); /* Separator 1:292 Figma */
    display: flex;
    flex-direction: column;
    font-family: 'Lexend', sans-serif;
    overflow: hidden;
    transition:
      width 0.3s cubic-bezier(0.33, 1, 0.68, 1),
      opacity 0.25s cubic-bezier(0.33, 1, 0.68, 1),
      transform 0.3s cubic-bezier(0.33, 1, 0.68, 1);
  }

  .sb-closed {
    width: 64px;
    opacity: 1;
    overflow: visible;
  }

  /* Rail replié : toggle en haut, avatar + réglages en bas — reste masqué */
  .sb-closed .sb-pillstack,
  .sb-closed .sb-active-wrap {
    display: none;
  }

  /* Rail replié + mode réglages : les sections restent atteignables en
     icônes seules (title = libellé) — sans elles, panneau ouvert sur rail
     replié n'aurait PLUS AUCUN sélecteur de section sur desktop. */
  .sb-closed .sb-nav {
    padding: 12px 0;
  }
  .sb-closed .sb-nav-head,
  .sb-closed .sb-nav-label {
    display: none;
  }
  .sb-closed .sb-nav-back {
    align-self: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    margin-bottom: 4px;
    color: var(--mb-orange);
  }
  .sb-closed .sb-nav-back :global(.sb-nav-back-chevron) {
    display: none;
  }
  .sb-closed .sb-nav-back :global(.sb-nav-back-home) {
    display: inline-flex;
  }
  .sb-closed .sb-nav-items {
    align-items: center;
  }
  .sb-closed .sb-nav-item {
    width: 40px;
    min-height: 40px;
    padding: 0;
    justify-content: center;
  }
  /* Rubriques : sur le rail, toutes leurs pages restent là, en icônes — le
     bouton de rubrique n'est plus qu'un filet, comme un intertitre. */
  .sb-closed .sb-nav-rubric {
    min-height: 0;
    width: 22px;
    height: 1px;
    padding: 0;
    margin: 8px auto;
    border: none;
    border-radius: 0;
    background: var(--mb-border-default);
    overflow: hidden;
    pointer-events: none;
  }
  .sb-closed .sb-nav-rubric > :global(*) {
    display: none;
  }
  .sb-closed .sb-nav-sub-rubric {
    margin: 0;
    padding: 0;
    border: none;
    align-items: center;
  }
  .sb-closed .sb-nav-links-ruled {
    border-top: none;
    margin-top: 0;
    padding-top: 0;
  }

  .sb-closed .sb-header {
    position: relative;
    flex-direction: column;
    /* header expanded : padding-top 22px + logo 49px centré par align-items,
       bouton 28px => son bord haut est à 22 + (49-28)/2 = 32.5px. Reproduit ici
       pour que le bouton reste à la même hauteur, replié ou déplié. gap 0 : le
       bouton d'accueil, vide ici (logo en absolu, texte masqué), repoussait
       sinon le bouton de 12px sous le logo qu'il remplace au survol. */
    gap: 0;
    padding: 32.5px 0 4px;
  }

  .sb-closed .sb-brand {
    display: none;
  }

  /* Rail replié : logo statique par défaut, icône toggle (sb-archive-btn) au
     survol du bouton — même emplacement, l'un remplace l'autre. Le logo est en
     position:absolute donc il peint au-dessus du bouton : il doit disparaître
     au survol, sinon les deux icônes se superposent. */
  .sb-closed .sb-logo {
    display: block;
    position: absolute;
    /* centré sur le bouton : 32.5 + (28-30)/2 */
    top: 31.5px;
    left: 50%;
    transform: translateX(-50%);
    width: 26px;
    height: 30px;
    pointer-events: none;
    opacity: 1;
    transition: opacity 0.15s;
  }

  .sb-closed .sb-header:has(.sb-archive-btn:hover) .sb-logo,
  .sb-closed .sb-header:has(.sb-archive-btn:focus-visible) .sb-logo {
    opacity: 0;
  }

  .sb-closed .sb-archive-btn :global(svg) {
    opacity: 0;
    transition: opacity 0.15s;
  }

  .sb-closed .sb-archive-btn:hover :global(svg),
  .sb-closed .sb-archive-btn:focus-visible :global(svg) {
    opacity: 1;
  }

  /* Au doigt, pas de survol pour révéler le bouton : l'icône prend la place du
     logo en permanence. Le rail est l'état de départ d'une tablette en portrait
     (stores/sidebar.js) — sans elle, rien n'y dit comment rouvrir l'historique. */
  @media (hover: none) {
    .sb-closed .sb-logo {
      opacity: 0;
    }
    .sb-closed .sb-archive-btn :global(svg) {
      opacity: 1;
    }
  }

  /* Rail replié : la carte se réduit à l'avatar cerclé, les deux boutons en
     icônes au-dessus. */
  .sb-closed .sb-user {
    margin: auto 0 18px;
    padding: 0;
    border: none;
    background: transparent;
    flex-direction: column-reverse;
    align-items: center;
    gap: 8px;
  }

  .sb-closed .sb-user-details {
    flex: none;
    width: auto;
    padding: 2px 2px 6px;
  }

  .sb-closed .sb-user-text {
    display: none;
  }

  /* Mobile: drawer overlay */
  @media (max-width: 768px) {
    .sb {
      position: fixed;
      top: 0;
      left: 0;
      /* !important : la largeur redimensionnée au drag (style inline,
         persistée jusqu'à 480px) déborderait sinon d'un petit écran et
         pousserait les boutons (fermer, langue, réglages) hors champ. */
      width: min(85vw, 320px) !important;
      /* Échelle mobile (voir .mobile-appbar dans style.css) : au-dessus du
         backdrop (8600) et de la barre d'app, sous les modales (9999+). */
      z-index: 8700;
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.15);
      transform: translateX(0);
      /* Encoche + indicateur home (viewport-fit=cover / contentInset never) :
         sans ces marges, le header et la ligne profil passent dessous. */
      padding-top: var(--safe-top, 0px);
      padding-bottom: var(--safe-bottom, 0px);
      padding-left: var(--safe-left, 0px);
    }

    .sb-closed {
      width: min(85vw, 320px) !important;
      opacity: 1;
      transform: translateX(-100%);
      box-shadow: none;
    }
  }

  /* Tablette en portrait, fenêtre étroite (769–1100 px, SIDEBAR_DRAWER_MAX_WIDTH
     de config/constants.js) : rail par défaut ; ouverte, la barre passe
     PAR-DESSUS la page au lieu de la pousser. La marge négative ne lui laisse
     occuper que la place du rail dans le flex d'.app-layout : la zone centrale
     garde sa largeur, et largeur et marge glissent du même pas — le bord de la
     page ne bouge pas pendant l'ouverture. Poussée, à 820 px, elle laissait
     ~150 px au document. Le voile : .sidebar-backdrop (style.css). */
  @media (min-width: 769px) and (max-width: 1100px) {
    .sb {
      /* Même échelle que le tiroir du téléphone : au-dessus du voile (8600),
         sous les modales (9999+). Positionnée : règle ≥ 769 px plus bas. */
      z-index: 8700;
      transition:
        width 0.3s cubic-bezier(0.33, 1, 0.68, 1),
        margin-right 0.3s cubic-bezier(0.33, 1, 0.68, 1),
        box-shadow 0.3s ease;
    }

    .sb:not(.sb-closed) {
      margin-right: calc(64px - var(--sb-open-w, 280px));
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.12);
    }
  }

  /* ── Brand header : logo mark + wordmark ── */
  .sb-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 22px 18px 4px;
  }

  .sb-logo {
    width: 43px;
    height: 49px;
    object-fit: contain;
    flex-shrink: 0;
    user-select: none;
  }

  /* Bloc logo+wordmark cliquable : reset de bouton, survol discret. */
  .sb-home-btn {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;
    background: none;
    border: none;
    padding: 4px;
    margin: -4px;
    border-radius: 8px;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    transition: background 0.15s;
  }
  .sb-home-btn:hover {
    background: var(--mb-orange-10);
  }

  .sb-brand {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.05;
  }

  /* Wordmark — spec : Congenial Medium (propriétaire) ; fallback Lexend 500 */
  .sb-wordmark {
    font-family: 'Congenial', 'Lexend', sans-serif;
    font-weight: 500;
    font-size: 22px;
    color: #000;
    letter-spacing: -0.3px;
  }

  .sb-subtitle {
    font-family: 'Lexend', sans-serif;
    font-weight: 200;
    font-size: 11px;
    color: #000;
    margin-top: 1px;
  }

  .sb-archive-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: none;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--mb-orange);
    flex-shrink: 0;
    transition:
      background 0.15s,
      opacity 0.15s;
  }

  .sb-archive-btn:hover {
    background: var(--mb-orange-10);
  }

  /* ── Search + Nouvelle Réunion : pills connectées ── */
  .sb-pillstack {
    display: flex;
    flex-direction: column;
    padding: 14px 18px 0;
  }

  .sb-new-btn {
    width: 100%;
    height: 42px;
    border-radius: var(--mb-radius-pill) var(--mb-radius-pill) 0 0;
    background: var(--mb-orange-10);
    border: 1px solid var(--mb-orange-20);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    font-family: 'Lexend', sans-serif;
    font-size: 15px;
    font-weight: 400;
    color: var(--mb-orange);
    transition: background 0.15s;
  }

  /* Cercle orange plein + glyphe clair (Tag Icon Container Figma) */
  .sb-new-btn .sb-new-icon {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--mb-orange);
    color: var(--mb-bg-warm);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .sb-new-btn:hover {
    background: var(--mb-orange-20);
  }

  /* Loupe de la recherche des réglages : sur le rail replié seulement — colonne
     ouverte, la pilule sous « Nouvelle réunion » la porte. */
  .sb:not(.sb-closed) .sb-nav-search {
    display: none;
  }
  .sb-closed .sb-nav-search {
    align-self: center;
    margin-bottom: 4px;
  }

  /* ── Mode réglages : sections du panneau ouvert ── */
  .sb-nav {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    padding: 14px 12px 16px;
  }
  /* « ‹ Accueil » : la sortie, en lien court au-dessus du titre. */
  .sb-nav-back {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px 8px;
    border: none;
    border-radius: 6px;
    background: none;
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    color: var(--brand-text);
    cursor: pointer;
    transition: background 0.15s;
  }
  .sb-nav-back:hover {
    background: var(--mb-orange-10);
  }
  .sb-nav-back :global(.sb-nav-back-home) {
    display: none;
  }
  .sb-nav-head {
    font-size: 15px;
    font-weight: 600;
    color: #000;
    padding: 2px 10px 2px;
  }
  .sb-nav-items {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  /* Liens (« Aide ») : hors de la liste d'onglets, au même pas qu'elle. */
  .sb-nav-links {
    margin-top: 1px;
  }
  /* Sans intertitre (« Aide », « Se déconnecter ») : un filet les détache des
     sections, comme le séparateur du menu « Mon compte » de MIA. */
  .sb-nav-links-ruled {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--mb-border-subtle);
  }
  /* Le même filet, quand une section sans groupe ouvre le pied de colonne :
     il passe au-dessus d'elle, au même pas que celui des liens. */
  .sb-nav-rule {
    flex-shrink: 0;
    height: 1px;
    margin: 9px 0;
    background: var(--mb-border-subtle);
  }
  .sb-closed .sb-nav-rule {
    width: 22px;
    margin: 8px auto;
    background: var(--mb-border-default);
  }
  .sb-nav-link {
    box-sizing: border-box;
    text-decoration: none;
  }
  /* « Se déconnecter » : le rouge des gestes qui mettent fin à quelque chose. */
  .sb-nav-danger,
  .sb-nav-danger .sb-nav-icon {
    color: var(--danger-strong);
  }
  .sb-nav-danger:hover {
    background: var(--danger-bg);
  }
  /* La flèche annonce le nouvel onglet ; rail replié, l'icône seule suffit. */
  .sb-nav-ext {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--mb-text-muted);
  }
  .sb-closed .sb-nav-ext {
    display: none;
  }
  .sb-nav-group {
    padding: 12px 10px 4px;
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--ink-muted);
  }
  /* Rail replié : un filet remplace l'intertitre — il garde la respiration
     entre les groupes là où le libellé ne tiendrait pas. */
  .sb-closed .sb-nav-group {
    padding: 0;
    margin: 8px auto;
    width: 22px;
    height: 1px;
    background: var(--mb-border-default);
    overflow: hidden;
    text-indent: -999px;
  }
  /* Enveloppe d'un groupe : invisible sous un intertitre (les onglets restent
     les enfants directs de la liste), en retrait sous une rubrique. */
  .sb-nav-sub {
    display: contents;
  }
  .sb-nav-sub-rubric {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 0 0 4px 18px;
    padding-left: 8px;
    border-left: 1px solid var(--mb-border-default);
  }
  .sb:not(.sb-closed) .sb-nav-sub-folded {
    display: none;
  }
  /* L'icône est sur la rubrique : ses pages n'en portent pas, colonne ouverte. */
  .sb:not(.sb-closed) .sb-nav-sub-rubric .sb-nav-icon {
    display: none;
  }
  /* Rubrique repliable (Administration) : une rangée comme les autres, son
     chevron à droite. */
  .sb-nav-rubric {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 34px;
    margin-top: 2px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: none;
    color: #000;
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background 0.15s;
  }
  .sb-nav-rubric:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  /* Rubrique fixe : un titre, pas un bouton — ni survol ni curseur. Ses pages
     se resserrent d'un cran (pointeur fin seulement) : quatorze pages et cinq
     rubriques tiennent alors dans une fenêtre de 900 px de haut. */
  .sb-nav-rubric-fixed {
    cursor: default;
    font-weight: 600;
  }
  .sb-nav-rubric-fixed:hover {
    background: none;
  }
  @media (pointer: fine) {
    .sb:not(.sb-closed) .sb-nav-rubric-fixed {
      min-height: 26px;
      margin-top: 1px;
    }
    .sb:not(.sb-closed) .sb-nav-sub-fixed {
      gap: 0;
      margin-bottom: 2px;
    }
    .sb:not(.sb-closed) .sb-nav-sub-fixed .sb-nav-item {
      min-height: 26px;
      font-size: 13px;
    }
  }
  .sb-nav-rubric :global(.sb-nav-chevron) {
    flex-shrink: 0;
    color: var(--mb-text-muted);
    transition: transform 0.15s;
  }
  .sb-nav-rubric[aria-expanded='false'] :global(.sb-nav-chevron) {
    transform: rotate(-90deg);
  }
  @media (pointer: coarse) {
    .sb:not(.sb-closed) .sb-nav-rubric {
      min-height: 44px;
    }
  }
  .sb-nav-item {
    /* Repère de la pastille « coin » sur le rail replié. */
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 32px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: none;
    color: #000;
    font-family: inherit;
    font-size: 13.5px;
    text-align: left;
    cursor: pointer;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  .sb-nav-item:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  /* Au doigt, la rangée reprend une cible de 44 px. Ici et pas dans la liste
     de style.css : la règle scopée ci-dessus, plus spécifique, l'emporterait. */
  @media (pointer: coarse) {
    .sb:not(.sb-closed) .sb-nav-item {
      min-height: 44px;
    }
  }
  .sb-nav-item-active,
  .sb-nav-item-active:hover {
    background: var(--mb-bg-tabs);
    border-color: var(--mb-border-card);
    font-weight: 600;
  }
  /* L'icône seule, sans tuile : la tuile de 28 px faisait des rangées de
     45 px, et le groupe « Outils » passait sous le pli à 800 px de haut. */
  .sb-nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    color: var(--mb-orange);
    flex-shrink: 0;
  }
  .sb-nav-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Libellé + phrase de la pastille (écran tactile seulement), l'un sous
     l'autre ; la pastille elle-même reste en bout de ligne. */
  .sb-nav-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .sb-nav-alert-text {
    display: none;
    font-size: 11.5px;
    font-weight: 400;
    line-height: 1.35;
    color: var(--mb-text-secondary);
    white-space: normal;
  }
  @media (hover: none) {
    .sb-nav-alert-text {
      display: block;
      padding: 1px 0 6px;
    }
    /* Entrée à phrase (colonne dépliée) : tuile d'icône et pastille à la
       hauteur du LIBELLÉ — celle d'une entrée d'une ligne —, pas au milieu du
       bloc de texte, où elles tombaient en face de la phrase. */
    .sb:not(.sb-closed) .sb-nav-item-alert {
      align-items: flex-start;
      padding-top: 12px;
    }
    .sb:not(.sb-closed) .sb-nav-item-alert > :global(.cad) {
      margin-top: 5px;
    }
  }
  .sb-closed .sb-nav-text {
    display: none;
  }

  .sb-active-wrap {
    padding: 10px 20px 0;
  }

  .sb-active-pill {
    width: 100%;
    height: 36px;
    border-radius: 6px;
    background: var(--mb-orange);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 12px;
    border: none;
    cursor: pointer;
    box-sizing: border-box;
  }

  .sb-active-pill:hover {
    background: var(--brand-strong);
  }

  .sb-active-name {
    font-family: 'Lexend', sans-serif;
    font-size: 12px;
    font-weight: 700;
    color: #fff;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sb-live-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: rgb(255, 60, 60);
    border: 2px solid rgb(196, 0, 0);
    flex-shrink: 0;
    animation: pulse-dot 1.5s ease-in-out infinite;
  }

  @keyframes pulse-dot {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.7;
      transform: scale(1.15);
    }
  }

  /* Hors réglages : « Accueil », puis la liste des réunions, qui défile
     seule (SidebarMeetings) — la colonne, elle, ne défile pas. */
  .sb-main-nav {
    padding-top: 12px;
    padding-bottom: 0;
    overflow: hidden;
  }
  /* « Accueil » prend la ligne ; bibliothèque réduite, « Mes tags » et « Mes
     templates » sont au bout, en carrés à icône seule, puis le chevron qui
     rend les tuiles. */
  .sb-home-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .sb:not(.sb-closed) .sb-home-row > .sb-nav-item {
    flex: 1;
    min-width: 0;
    width: auto;
  }
  .sb-square {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 1px solid var(--mb-border-card);
    border-radius: 8px;
    background: var(--mb-bg-surface);
    color: var(--mb-orange);
    cursor: pointer;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  .sb-square:hover {
    background: rgb(var(--brand-rgb) / 0.06);
    border-color: rgb(var(--brand-rgb) / 0.4);
  }
  .sb-square:focus-visible,
  .sb-tile:focus-visible,
  .sb-lib-head:focus-visible,
  .sb-lib-open:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  /* La page ouverte : le fond et le bord de l'entrée active de la colonne. */
  .sb-square-on,
  .sb-square-on:hover,
  .sb-tile-on,
  .sb-tile-on:hover {
    background: var(--mb-bg-tabs);
    border-color: var(--mb-border-card);
  }
  .sb-lib-open {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--ink-muted);
    cursor: pointer;
  }
  .sb-lib-open:hover,
  .sb-lib-head:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  /* Ma bibliothèque, en grand : un intertitre qui la réduit (même encre que
     ceux de la liste des réunions), puis deux tuiles sur deux colonnes. */
  .sb-lib {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 6px;
  }
  .sb-lib-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    height: 26px;
    padding: 0 5px 0 10px;
    border: none;
    border-radius: 8px;
    background: none;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink-muted);
    text-align: left;
    cursor: pointer;
  }
  .sb-lib-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .sb-tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    min-width: 0;
    padding: 9px 10px 8px;
    border: 1px solid var(--mb-border-card);
    border-radius: 10px;
    background: var(--mb-bg-surface);
    font-family: 'Lexend', sans-serif;
    font-size: 13px;
    font-weight: 500;
    color: var(--mb-text-primary);
    text-align: left;
    cursor: pointer;
    transition:
      background 0.15s,
      border-color 0.15s;
  }
  .sb-tile:hover {
    background: rgb(var(--brand-rgb) / 0.06);
    border-color: rgb(var(--brand-rgb) / 0.4);
  }
  .sb-tile-on {
    font-weight: 600;
  }
  .sb-tile-icon {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    background: rgb(var(--brand-rgb) / 0.1);
    color: var(--mb-orange);
  }
  .sb-tile-label {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (pointer: coarse) {
    .sb-square {
      width: 44px;
      height: 44px;
    }
    .sb-lib-open {
      width: 32px;
      height: 44px;
    }
    .sb-lib-head {
      height: 36px;
    }
    .sb-tile {
      padding: 11px 12px 10px;
    }
  }
  /* Rail replié : la ligne n'a plus que l'icône d'« Accueil », rangée avec
     les autres. */
  .sb-closed .sb-home-row {
    display: contents;
  }

  /* ── Carte du compte (bas de la colonne) ── */
  .sb-user {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: auto 12px 14px;
    padding: 8px;
    border: 1px solid var(--mb-border-card);
    border-radius: 14px;
    background: var(--mb-bg-surface);
    flex-shrink: 0;
  }

  /* L'identité et le crédit mènent à « Usage & crédits ». Le bas garde de
     quoi loger l'étiquette posée sous l'avatar (ui/CreditAvatar.svelte). */
  .sb-user-details {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    width: 100%;
    padding: 2px 2px 4px;
    border: none;
    border-radius: 10px;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .sb-user-details:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  .sb-user-details:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .sb-user-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
  }

  .sb-user-name {
    font-family: 'Lexend', sans-serif;
    font-weight: 500;
    font-size: 13px;
    color: #000;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sb-user-line {
    font-size: 11px;
    color: var(--mb-text-tertiary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .sb-user-line-out {
    color: var(--danger-text);
    font-weight: 500;
  }

  /* Téléphone : la carte du compte s'ouvre depuis l'avatar de la barre d'app
     (MobileAppBar), le tiroir ne garde que la navigation. APRÈS la règle de
     base de .sb-user : à spécificité égale, l'ordre décide. */
  @media (max-width: 768px) {
    .sb-user {
      display: none;
    }
  }

  /* Resize handle (desktop only — mobile sb is position:fixed for drawer) */
  @media (min-width: 769px) {
    .sb {
      position: relative;
    }
  }
  .sb-resize-handle {
    position: absolute;
    top: 0;
    right: -3px;
    width: 6px;
    height: 100%;
    cursor: col-resize;
    z-index: 10;
    user-select: none;
    background: transparent;
    transition: background 0.15s;
  }
  .sb-resize-handle:hover {
    background: color-mix(
      in srgb,
      color-mix(in srgb, var(--brand) 42.4%, #ffffff) 25%,
      transparent
    );
  }
  .sb-resize-handle::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 2px;
    height: 40px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--brand-secondary) 20.7%, #afafaf);
    opacity: 0;
    transition: opacity 0.15s;
  }
  .sb-resize-handle:hover::after,
  .sb-resizing .sb-resize-handle::after {
    opacity: 1;
  }
  .sb-resizing {
    transition: none !important;
  }
  @media (max-width: 768px) {
    .sb-resize-handle {
      display: none;
    }
  }
</style>
