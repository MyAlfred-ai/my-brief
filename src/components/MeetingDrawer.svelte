<script>
  /**
   * La zone de droite d'une réunion, à l'ordinateur : UN panneau à la fois —
   * les actions, les notes ou Alfred —, ouvert par les trois boutons de
   * l'en-tête (MeetingDrawerButtons). Chaque panneau a sa teinte, celle de son
   * bouton ; retoucher le bouton, « Replier » ou Échap rendent la largeur à la
   * conversation.
   *
   * Décision du 2026-12-16, contre deux zones voisines : Alfred avait sa marge
   * (LiveSideColumn) et sa pastille dans le dock, le tiroir des actions et des
   * notes se posait par-dessus — et la pastille recouvrait le champ de la marge
   * (197 px à 1 280 px de large, mesuré). Une seule zone règle les deux : rien
   * ne se chevauche, et il n'y a plus qu'un endroit où regarder.
   *
   * Monté UNE fois par App.svelte pour l'enregistrement comme pour la réunion
   * rouverte : les actions et les notes arrivent par les slots, avec les
   * données et les fonctions d'App. Seul le panneau visible est monté — les
   * notes sont liées à App et gardées en base à la frappe, rien ne se perd à
   * changer de panneau.
   *
   * ── Alfred ───────────────────────────────────────────────────────────────
   * En direct (`live`), pour un compte qui y a droit : sa conversation
   * (AiHelpDesk). Sur une réunion rouverte où il est intervenu (`meeting`) : sa
   * relecture (AiHelpHistory) — même bouton, même zone, même teinte. Après la
   * réunion c'était un onglet de la barre des documents ; l'écran de résumé
   * montre désormais notes, actions et Alfred comme le direct.
   *
   * C'est ici que la scène du bas de la transcription (AiHelpStage) apprend
   * si elle doit se taire : `aiHelpMargin` vaut vrai tant que la conversation
   * est affichée dans la zone. Un autre panneau ouvert, ou la zone repliée,
   * et les interventions d'Alfred reviennent en carte sous la transcription —
   * elles ne peuvent pas être manquées.
   *
   * « Ouvrir la conversation » (`aiHelpDeskOpen` : une carte, la voix) ouvre
   * ce panneau au lieu d'une fenêtre de plus. Et au démarrage d'une réunion où
   * Alfred est allumé, la zone s'ouvre sur lui si elle était repliée — une
   * fois par réunion : la replier ensuite est respecté.
   *
   * Sur écran large, la conversation ou le document se range à côté
   * (style.css, .content-layout) ; en dessous, la zone se pose par-dessus.
   * Elle s'arrête toujours au-dessus du dock (z 50). Au téléphone elle n'existe pas : les feuilles de
   * MobileMeetingOverlays et la scène d'Alfred font ce travail.
   */
  import { onDestroy, onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { uiText } from '../store.js';
  import {
    meetingDrawer,
    meetingHeadHeight,
    showMeetingDrawerTab,
    closeMeetingDrawer,
  } from '../stores/meetingDrawer.js';
  import {
    aiHelp,
    aiHelpDeskOpen,
    aiHelpEnded,
    aiHelpHistoryItems,
    aiHelpMargin,
    aiHelpSize,
    AI_HELP_SCALES,
    AI_HELP_SIZE_MAX,
  } from '../stores/aiHelp.js';
  import AiHelpDesk from './aiHelp/AiHelpDesk.svelte';
  import AiHelpHistory from './aiHelp/AiHelpHistory.svelte';
  import IconFold from '~icons/solar/alt-arrow-right-linear';

  /** L'écran est celui de la réunion en direct : Alfred peut y avoir son panneau. */
  export let live = false;
  /** La réunion affichée (`historyItems`) : ce qu'Alfred y a dit se relit ici. */
  export let meeting = null;

  const WIDE = '(min-width: 769px)';
  let wide = typeof window !== 'undefined' && !!window.matchMedia?.(WIDE).matches;
  let mql = null;
  const onWide = (e) => (wide = e.matches);
  onMount(() => {
    mql = window.matchMedia?.(WIDE) || null;
    mql?.addEventListener?.('change', onWide);
  });

  $: T = $uiText.meetingHead;
  $: showAi = live && wide && $aiHelp.available && !!$aiHelp.meetingId;
  // Réunion rouverte : Alfred n'a de panneau que s'il y a quelque chose à relire.
  $: told = !live && aiHelpHistoryItems(meeting, $aiHelpEnded).length > 0;

  // Ces deux déclarations ÉCRIVENT dans le store de la zone : elles précèdent
  // celles qui le lisent (`tab`), sinon Svelte ne les rejoue pas dans le même
  // passage et la scène apprendrait l'ouverture avec un temps de retard.
  $: if (showAi && $aiHelpDeskOpen) {
    showMeetingDrawerTab('alfred');
    aiHelpDeskOpen.set(false);
  }
  // Une fois par réunion : la replier ensuite ne la rouvre pas.
  let greeted = '';
  $: greet(showAi ? $aiHelp.meetingId : '', $aiHelp.enabled);
  function greet(meetingId, enabled) {
    if (!meetingId || !enabled || greeted === meetingId) return;
    greeted = meetingId;
    if (!get(meetingDrawer)) showMeetingDrawerTab('alfred');
  }

  // L'onglet d'Alfred, retenu d'une réunion à l'autre, n'ouvre rien ailleurs.
  $: tab = $meetingDrawer === 'alfred' && !showAi && !told ? null : $meetingDrawer;
  $: aiHelpMargin.set(showAi && tab === 'alfred');
  $: size = Math.min(AI_HELP_SIZE_MAX, Math.max(0, $aiHelpSize));
  $: label = tab === 'alfred' ? $aiHelp.wakeWord || $uiText.aiHelp.name : tab ? T[tab] : '';

  // Sous l'en-tête, dont la hauteur change (titre sur deux lignes, boutons à la
  // ligne) : 20 px de marge de la page, l'en-tête, 8 px d'air.
  $: top = $meetingHeadHeight ? `${20 + $meetingHeadHeight + 8}px` : null;

  // Échap rend la place à la conversation — sauf quand on écrit à Alfred : une
  // touche de trop n'y ferme pas tout.
  function onKeydown(e) {
    if (e.key !== 'Escape' || e.defaultPrevented || (tab === 'alfred' && showAi)) return;
    e.stopPropagation();
    closeMeetingDrawer();
  }

  onDestroy(() => {
    mql?.removeEventListener?.('change', onWide);
    aiHelpMargin.set(false);
  });
</script>

{#if tab}
  <!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
  <aside
    class="mdw"
    data-zone={tab}
    aria-label={label}
    style:--ai-scale={tab === 'alfred' ? AI_HELP_SCALES[size] : null}
    style:top
    on:keydown={onKeydown}
  >
    {#if tab === 'alfred' && showAi}
      <AiHelpDesk embedded onFold={closeMeetingDrawer} />
    {:else if tab === 'alfred'}
      <AiHelpHistory {meeting} onFold={closeMeetingDrawer} />
    {:else}
      <!-- Le panneau porte déjà son titre : la zone n'ajoute que de quoi la replier. -->
      <button
        type="button"
        class="mdw-close"
        aria-label={T.foldDrawer}
        title={T.foldDrawer}
        on:click={closeMeetingDrawer}
      >
        <IconFold width="20" height="20" aria-hidden="true" />
      </button>
      <div class="mdw-body">
        {#if tab === 'actions'}
          <slot name="actions" />
        {:else}
          <slot name="notes" />
        {/if}
      </div>
    {/if}
  </aside>
{/if}

<style>
  /* Au-dessus du fondu de bas de page (z 40), sous le dock (z 50). Sa largeur
     (--zone-w) est posée par style.css sur .main-area, qui range aussi le
     contenu à côté d'elle sur écran large. */
  .mdw {
    --z: var(--brand);
    --z-ink: var(--brand-text-strong);
    --z-line: color-mix(in srgb, var(--brand) 42%, #fff);
    --z-soft: var(--brand-soft-12);
    position: absolute;
    top: 96px;
    right: 20px;
    bottom: 20px;
    z-index: 48;
    width: min(var(--zone-w, 400px), calc(100% - 40px));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 6px 6px;
    border: 1.5px solid var(--z-line);
    border-radius: 20px;
    background: var(--mb-bg-surface);
    box-shadow: 0 30px 60px -28px rgb(0 0 0 / 0.28);
    animation: mdw-in 0.2s ease-out;
  }
  .mdw[data-zone='notes'] {
    --z: var(--notes);
    --z-ink: var(--notes-ink);
    --z-line: var(--notes-line);
    --z-soft: var(--notes-soft);
  }
  .mdw[data-zone='alfred'] {
    --z: var(--ai);
    --z-ink: var(--ai-ink);
    --z-line: var(--ai-line);
    --z-soft: var(--ai-soft);
    padding: 12px 14px 14px;
  }
  /* Elle s'arrête au-dessus du dock, qu'elle laisse libre. */
  :global(.main-area:has(.dock-wrapper)) > .mdw {
    bottom: 104px;
  }
  @keyframes mdw-in {
    from {
      opacity: 0;
      transform: translateX(12px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mdw {
      animation: none;
    }
  }
  .mdw-close {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 1;
    width: 40px;
    height: 40px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 12px;
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
  }
  .mdw-close:hover {
    background: var(--z-soft);
    color: var(--z-ink);
  }
  .mdw-close:focus-visible {
    outline: 2px solid var(--z-ink);
    outline-offset: 2px;
  }
  .mdw-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  /* Les panneaux, dimensionnés autrefois par la colonne : ici par la zone. */
  .mdw-body > :global(.actions-panel-new),
  .mdw-body > :global(.notes-panel) {
    flex: 1;
    width: auto;
    margin: 0;
    min-height: 0;
  }
  /* Leur titre prend la teinte de la zone, et laisse la place du bouton
     « Replier » ; le compteur des actions passe dessous s'il manque de place. */
  .mdw-body :global(.ap-header),
  .mdw-body :global(.np-header) {
    flex-wrap: wrap;
    min-height: 28px;
    padding: 4px 48px 0 14px;
  }
  .mdw-body :global(.ap-title),
  .mdw-body :global(.np-title) {
    font-size: 16px;
    font-weight: 600;
    white-space: nowrap;
    color: var(--z-ink);
  }
  .mdw-body :global(.ap-header .ap-title-icon),
  .mdw-body :global(.np-header .np-title-icon) {
    color: var(--z-ink);
  }
  .mdw[data-zone='notes'] :global(.np-card) {
    border-color: var(--z-line);
  }
  .mdw[data-zone='notes'] :global(.np-card:focus-within) {
    border-color: var(--z);
  }
  .mdw > :global(.aidk),
  .mdw > :global(.aih) {
    flex: 1;
    min-height: 0;
  }
  @media (max-width: 768px) {
    .mdw {
      display: none;
    }
  }
</style>
