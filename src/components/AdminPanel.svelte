<script>
  /**
   * Administration — l'espace de l'ORGANISATION, ouvert par le bouton « Admin »
   * de la carte du compte. Coquille PanelShell ; sections dans la sidebar
   * (desktop) et dans le déroulant PanelTabs (mobile), via stores/panels.js.
   *
   * Un TABLEAU DE BORD pour accueil (ce qui reste à régler, et où), puis cinq
   * GROUPES rangés par moment, comme la colonne de « Réglages » : les
   * personnes, pendant la réunion, après la réunion, l'organisation, les
   * fournisseurs. Une page par SUJET, ses réglages sous les yeux : « Comptes
   * rendus » porte le modèle de rédaction et les templates, « Infographies »
   * l'activation, le moteur et le rappel du logo. Le catalogue et ses raisons
   * vivent dans config/adminSections.js.
   *
   * Depuis la Phase 5 du
   * refactoring, la gestion des templates transverses passe par le composant
   * partagé TemplateEditor (le même que « Mes templates » — l'ancienne copie
   * locale de ~600 lignes dupliquait tout, et n'inspectait pas la réponse
   * 200 + {ok:false} de routes/templates.js : un `value_invalid` s'affichait
   * « sauvegardé » alors que rien n'était écrit).
   *
   * Les pages sont autonomes : elles portent leur propre chargement, leurs
   * erreurs et leurs appels API. Deux composants servent plusieurs pages, par
   * leur prop `view` : AiTab (« Clés API », « Transcription », « Comptes
   * rendus », « Infographies ») et BrandingTab (« Identité », « Vocabulaire et
   * corrections »).
   */
  import IconShield from '~icons/solar/shield-user-linear';
  import IconTemplates from '~icons/solar/clipboard-list-linear';
  import IconUsers from '~icons/solar/users-group-rounded-linear';
  import IconGroups from '~icons/solar/users-group-two-rounded-linear';
  import IconKey from '~icons/solar/key-minimalistic-linear';
  import IconShare from '~icons/solar/square-share-line-linear';
  import IconChart from '~icons/solar/chart-2-linear';
  import IconPalette from '~icons/solar/palette-linear';
  import IconMic from '~icons/solar/microphone-3-linear';
  import IconGallery from '~icons/solar/gallery-linear';
  import IconLogin from '~icons/solar/login-3-linear';
  import IconOrganization from '~icons/solar/buildings-2-linear';
  import IconDashboard from '~icons/solar/widget-5-linear';
  import IconCompany from '~icons/solar/notebook-linear';
  import IconMcp from '~icons/solar/server-path-linear';
  import IconBrain from './icons/BrainIcon.svelte';
  import IconAiHelp from './icons/AiHelpIcon.svelte';
  import AiHelpTab from './admin/AiHelpTab.svelte';
  import DashboardTab from './admin/DashboardTab.svelte';

  import { onDestroy } from 'svelte';

  import { forceReauth } from '../utils/httpErrorHandler.js';
  import { get as apiGet, post as apiPost } from '../services/apiClient.js';
  import PanelShell from './PanelShell.svelte';
  import PanelTabs from './PanelTabs.svelte';
  import {
    panelNav,
    registerPanelNav,
    selectPanelSection,
    clearPanelNav,
  } from '../stores/panels.js';
  import TemplateEditor from './TemplateEditor.svelte';
  import { DEFAULT_EDITABLE_TEMPLATES } from '../config/templates.js';
  import { ADMIN_RUBRICS, ADMIN_SECTIONS } from '../config/adminSections.js';
  import UsersTab from './admin/UsersTab.svelte';
  import GroupsTab from './admin/GroupsTab.svelte';
  import AuthTab from './admin/AuthTab.svelte';
  import AiTab from './admin/AiTab.svelte';
  import BrandingTab from './admin/BrandingTab.svelte';
  import ActionsTab from './admin/ActionsTab.svelte';
  import StatsTab from './admin/StatsTab.svelte';
  import CreditsTab from './admin/CreditsTab.svelte';
  import MyBrainTab from './admin/MyBrainTab.svelte';
  import InfographicRefs from './admin/InfographicRefs.svelte';
  import McpTab from './admin/McpTab.svelte';
  import { auth } from '../stores/auth.js';
  import { configChecks } from '../stores/configChecks.js';
  import { alertsBySection } from '../utils/configAlerts.js';
  import { uiText } from '../store.js';

  export let onClose = () => {};
  // userInfo provient de /api/init (header X-User-Email injecté par OIDC).
  export let userInfo = null;

  // SEULE source : le rôle du document `user`, tel que le serveur le renvoie.
  // Toute autre règle d'affichage (domaine de l'email, par exemple) ouvrirait
  // le panneau à quelqu'un que les routes /api/admin refusent ensuite, et
  // l'écran ne saurait afficher que des 403.
  $: authenticated = $auth.user?.role === 'admin';

  // Les pages, leurs rubriques et leurs raisons vivent dans
  // config/adminSections.js (la recherche des réglages les lit aussi). Ne
  // restent ici que les icônes.
  const RUBRIC_ICONS = {
    people: IconUsers,
    during: IconMic,
    after: IconTemplates,
    organization: IconOrganization,
    providers: IconKey,
  };
  // L'icône d'une page ne se voit que sur le rail replié et dans le déroulant
  // du téléphone : colonne ouverte, c'est sa rubrique qui la porte.
  const SECTION_ICONS = {
    dashboard: IconDashboard,
    users: IconUsers,
    groups: IconGroups,
    auth: IconLogin,
    transcription: IconMic,
    aihelp: IconAiHelp,
    summary: IconTemplates,
    infographic: IconGallery,
    actions: IconShare,
    mybrain: IconBrain,
    mcp: IconMcp,
    branding: IconPalette,
    company: IconCompany,
    ai: IconKey,
    stats: IconChart,
  };
  // Pastille de chaque section : ce que le diagnostic d'organisation y trouve à
  // régler (stores/configChecks.js). La sidebar et le déroulant mobile la rendent.
  $: alerts = alertsBySection($configChecks.organization, $uiText.configChecks);
  // Une page sans rubrique (le tableau de bord) n'a ni groupe ni icône de
  // groupe : la colonne la rend comme une entrée simple, au-dessus des autres.
  $: TABS = ADMIN_SECTIONS.map(({ id, rubric, label }) => ({
    id,
    label: label($uiText),
    icon: SECTION_ICONS[id],
    groupId: rubric || '',
    group: rubric ? ADMIN_RUBRICS[rubric].label($uiText) : '',
    groupIcon: rubric ? RUBRIC_ICONS[rubric] : null,
    alert: alerts[id] || null,
  }));
  const HOME_TAB = 'dashboard';
  // Sections rendues par la SIDEBAR (desktop) et le déroulant PanelTabs
  // (mobile) — voir stores/panels.js. Enregistrées seulement pour un admin :
  // pour tout autre compte, ce panneau n'affiche qu'un refus, et un menu de
  // sections à gauche promettrait des écrans inaccessibles.
  $: if (authenticated) {
    registerPanelNav('admin', {
      title: $uiText.buttons.administration,
      items: TABS,
      active: HOME_TAB,
      collapsible: true,
      fixed: true,
    });
  }
  $: activeTab =
    $panelNav.owner === 'admin' && TABS.some((t) => t.id === $panelNav.active)
      ? $panelNav.active
      : HOME_TAB;
  onDestroy(() => clearPanelNav('admin'));

  const templatesApi = {
    list: () => apiGet('/templates'),
    save: (payload) => apiPost('/templates/save', payload),
    remove: (value) => apiPost('/templates/delete', { value }),
  };

  // Textes de l'éditeur : dans le dictionnaire comme les autres onglets (FR et
  // EN). Le libellé FR reste la langue d'ÉDITION principale (`lang="fr"`) :
  // les templates transverses sont ceux de l'organisation, pas de l'interface.
  $: templatesTexts = $uiText.adminTemplates;
</script>

<PanelShell
  title={$uiText.buttons.administration}
  icon={IconShield}
  {onClose}
  closeLabel={$uiText.buttons.close}
>
  <svelte:fragment slot="title-extra">
    {#if authenticated && userInfo?.email}
      <span class="ap-whoami" title={userInfo.email}>{userInfo.email}</span>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="tabs">
    {#if authenticated}
      <!-- Mobile uniquement : sur desktop, les sections vivent dans la sidebar. -->
      <PanelTabs
        tabs={TABS}
        active={activeTab}
        onSelect={selectPanelSection}
        ariaLabel={$uiText.adminPanel.sectionsLabel}
      />
    {/if}
  </svelte:fragment>

  {#if !authenticated}
    <!-- Accès réservé : la garde est le rôle `admin` du compte, vérifié côté
         serveur sur chaque route /api/admin. -->
    <div class="ap-login">
      <p>{$uiText.adminPanel.restricted}</p>
      {#if userInfo?.email}
        <span class="ap-err">{$uiText.adminPanel.noAccess.replace('{email}', userInfo.email)}</span>
      {:else}
        <span class="ap-err">{$uiText.adminPanel.signInRequired}</span>
      {/if}
      <button class="ap-btn-primary" on:click={onClose}>{$uiText.buttons.close}</button>
    </div>
  {:else if activeTab === 'dashboard'}
    <div class="ap-body"><DashboardTab pages={TABS} /></div>
  {:else if activeTab === 'stats'}
    <div class="ap-body"><StatsTab /></div>
  {:else if activeTab === 'users'}
    <div class="ap-body"><UsersTab /></div>
  {:else if activeTab === 'groups'}
    <!-- Les groupes fixent le crédit de temps ; son suivi les suit, sur la
         même page — c'était une page à part, sous « Coûts ». -->
    <div class="ap-body">
      <GroupsTab />
      <section class="ap-part" aria-labelledby="ap-credits-title">
        <h3 id="ap-credits-title" class="ap-part-title">{$uiText.myStats.creditsTabLabel}</h3>
        <CreditsTab />
      </section>
    </div>
  {:else if activeTab === 'auth'}
    <div class="ap-body"><AuthTab /></div>
  {:else if activeTab === 'ai'}
    <div class="ap-body"><AiTab view="keys" /></div>
  {:else if activeTab === 'transcription'}
    <div class="ap-body"><AiTab view="transcription" /></div>
  {:else if activeTab === 'summary'}
    <!-- Le modèle qui rédige, puis les templates qu'il suit : un seul sujet.
         Le maître-détail des templates garde une hauteur à lui — dans une page
         qui défile, il n'a plus « tout le reste » à prendre. -->
    <div class="ap-body">
      <AiTab view="summary" />
      <section class="ap-part ap-part-templates" aria-labelledby="ap-templates-title">
        <h3 id="ap-templates-title" class="ap-part-title">{templatesTexts.tabLabel}</h3>
        <p class="ap-part-intro">{templatesTexts.intro}</p>
        <!-- defaultTemplates : les templates par défaut du code, fusionnés
             dans la liste et modifiables — la sauvegarde crée en base un
             template de même `value`, qui prend le pas partout. -->
        <div class="ap-templates">
          <TemplateEditor
            api={templatesApi}
            texts={templatesTexts}
            lang="fr"
            onAuthRedirect={forceReauth}
            refetchAfterSave={true}
            defaultTemplates={DEFAULT_EDITABLE_TEMPLATES}
          />
        </div>
      </section>
    </div>
  {:else if activeTab === 'infographic'}
    <div class="ap-body">
      <AiTab view="infographic" />
      <InfographicRefs issues={$configChecks.organization} />
    </div>
  {:else if activeTab === 'actions'}
    <div class="ap-body"><ActionsTab /></div>
  {:else if activeTab === 'company'}
    <div class="ap-body"><BrandingTab view="company" /></div>
  {:else if activeTab === 'branding'}
    <div class="ap-body"><BrandingTab view="look" /></div>
  {:else if activeTab === 'mybrain'}
    <div class="ap-body"><MyBrainTab /></div>
  {:else if activeTab === 'mcp'}
    <div class="ap-body"><McpTab /></div>
  {:else if activeTab === 'aihelp'}
    <div class="ap-body"><AiHelpTab /></div>
  {/if}
</PanelShell>

<style>
  .ap-whoami {
    font-size: 11.5px;
    color: var(--ink-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Login ── */
  .ap-login {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 56px 24px;
  }
  .ap-login p {
    color: var(--ink-muted);
    margin: 0;
    font-size: 14px;
  }
  .ap-err {
    color: var(--danger-strong);
    font-size: 12px;
  }
  .ap-btn-primary {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    background: var(--brand);
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 9px 18px;
    font-size: 13px;
    cursor: pointer;
    font-weight: 600;
    letter-spacing: 0.01em;
    transition:
      background 0.15s,
      box-shadow 0.15s;
    box-shadow: 0 2px 8px -2px rgb(var(--brand-rgb) / 0.45);
  }
  .ap-btn-primary:hover {
    background: var(--brand-strong);
  }

  /* ── Tabs : voir PanelTabs.svelte (pastilles desktop, déroulant mobile) ── */

  /* ── Body des pages ── */
  /* Une PARTIE de page (le suivi du crédit sous les groupes, les templates
     sous le modèle de rédaction) : un titre, puis son contenu. */
  .ap-part {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 6px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .ap-part-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--ink);
  }
  .ap-part-intro {
    margin: 0;
    font-size: 0.88rem;
    color: var(--ink-muted);
    line-height: 1.5;
  }
  /* Le maître-détail des templates a ses propres colonnes qui défilent : il
     lui faut une hauteur, que la page (qui défile aussi) ne lui donne plus. */
  .ap-templates {
    display: flex;
    flex-direction: column;
    height: min(640px, 78vh);
    min-height: 420px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .ap-body {
    /* Lu par l'en-tête collant de la liste des utilisateurs (UsersTab) : un
       élément `sticky` s'arrête au bord du padding de la zone qui défile, pas
       à son bord — il remonte d'autant pour ne pas laisser passer les lignes
       au-dessus de lui. */
    --ap-body-pad-top: 18px;
    width: 100%;
    box-sizing: border-box;
    overflow-y: auto;
    padding: var(--ap-body-pad-top) 22px 22px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
  }

  @media (max-width: 640px) {
    .ap-body {
      --ap-body-pad-top: 14px;
      padding: var(--ap-body-pad-top) 16px 14px;
    }
  }
</style>
