<script>
  /**
   * Les boutons de la zone de droite (MeetingDrawer), dans l'en-tête de la
   * réunion — en direct (LiveHeader) comme rouverte (MeetingHeader) :
   * « Actions », « Notes » et Alfred. Au même rang, parce qu'ils ouvrent la
   * même zone (décision du 2026-12-16) : un bouton enfoncé = son panneau est
   * ouvert ; le toucher à nouveau replie la zone.
   *
   * Alfred a son bouton en direct (`alfred="live"`, si le compte y a droit) et
   * sur une réunion rouverte où il est intervenu (`alfred="history"`) : le
   * même bouton au même endroit, qui ouvre là sa conversation, ici sa
   * relecture. Il était, après la réunion, un onglet de la barre des
   * documents — à côté de la transcription et des résumés, alors qu'on ne le
   * partage ni ne l'imprime.
   *
   * Chacun sa teinte (`data-zone`) : la marque pour les actions, --notes pour
   * les notes, --ai pour Alfred. Le panneau ouvert reprend celle de son
   * bouton — c'est ce qui dit, d'un coup d'œil, lequel des trois on regarde.
   *
   * Le nombre d'actions reste lisible zone repliée, et le bouton s'allume un
   * instant quand une action est détectée ou affinée (`flash`). Alfred, lui,
   * compte ses interventions qui attendent, et son orbe vit sur le bouton :
   * c'est tout ce qu'il reste de sa pastille du dock.
   *
   * Ordinateur seulement : au téléphone, la barre de réunion ouvre ses
   * propres feuilles.
   */
  import { uiText } from '../store.js';
  import { meetingDrawer, toggleMeetingDrawer } from '../stores/meetingDrawer.js';
  import { aiHelp, aiHelpOrb, aiHelpOpenItems } from '../stores/aiHelp.js';
  import AiOrb from './aiHelp/AiOrb.svelte';
  import IconChecklist from '~icons/solar/checklist-minimalistic-linear';
  import IconNotes from '~icons/solar/notes-linear';

  export let actionsCount = 0;
  export let flash = false;
  /**
   * Le bouton d'Alfred : `'live'` en direct (si le compte y a droit),
   * `'history'` sur une réunion rouverte où il est intervenu, `false` sinon.
   * @type {false|'live'|'history'}
   */
  export let alfred = false;

  $: T = $uiText.meetingHead;
  $: live = alfred === 'live' && $aiHelp.available && !!$aiHelp.meetingId;
  $: withAlfred = live || alfred === 'history';
  $: alfredOpen = $meetingDrawer === 'alfred';
  // Relue après coup, plus rien n'attend : ni compteur, ni orbe qui s'anime.
  $: waiting = live && $aiHelp.enabled ? $aiHelpOpenItems.length : 0;
</script>

<span class="mdb">
  <button
    type="button"
    class="mdb-btn"
    class:mdb-flash={flash}
    data-zone="actions"
    aria-pressed={$meetingDrawer === 'actions'}
    on:click={() => toggleMeetingDrawer('actions')}
  >
    <IconChecklist width="18" height="18" aria-hidden="true" />
    <span>{T.actions}</span>
    {#if actionsCount > 0}<em class="mdb-count">{actionsCount}</em>{/if}
  </button>
  <button
    type="button"
    class="mdb-btn"
    data-zone="notes"
    aria-pressed={$meetingDrawer === 'notes'}
    on:click={() => toggleMeetingDrawer('notes')}
  >
    <IconNotes width="18" height="18" aria-hidden="true" />
    <span>{T.notes}</span>
  </button>
  {#if withAlfred}
    <button
      type="button"
      class="mdb-btn"
      data-zone="alfred"
      aria-pressed={alfredOpen}
      on:click={() => toggleMeetingDrawer('alfred')}
    >
      <AiOrb state={live ? $aiHelpOrb : 'listen'} size={22} inverse={alfredOpen} />
      <span>{$aiHelp.wakeWord || $uiText.aiHelp.name}</span>
      {#if waiting > 0}<em class="mdb-count">{waiting}</em>{/if}
    </button>
  {/if}
</span>

<style>
  .mdb {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 8px;
    flex: none;
  }
  /* Une zone = quatre valeurs : le plein, l'encre, le filet, le voile. */
  .mdb-btn {
    --z: var(--brand);
    --z-ink: var(--brand-text-strong);
    --z-line: color-mix(in srgb, var(--brand) 42%, #fff);
    --z-soft: var(--brand-soft-12);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 40px;
    padding: 0 14px 0 12px;
    border: 1.5px solid var(--z-line);
    border-radius: 999px;
    background: var(--mb-bg-surface);
    color: var(--z-ink);
    font-family: 'Lexend', sans-serif;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s,
      color 0.15s;
  }
  .mdb-btn[data-zone='notes'] {
    --z: var(--notes);
    --z-ink: var(--notes-ink);
    --z-line: var(--notes-line);
    --z-soft: var(--notes-soft);
  }
  .mdb-btn[data-zone='alfred'] {
    --z: var(--ai);
    --z-ink: var(--ai-ink);
    --z-line: var(--ai-line);
    --z-soft: var(--ai-soft);
    padding-left: 8px;
  }
  .mdb-btn:hover {
    background: var(--z-soft);
  }
  .mdb-btn[aria-pressed='true'] {
    border-color: var(--z);
    background: var(--z);
    color: #fff;
  }
  .mdb-btn:focus-visible {
    outline: 2px solid var(--z-ink);
    outline-offset: 2px;
  }
  .mdb-count {
    min-width: 20px;
    height: 20px;
    box-sizing: border-box;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    background: var(--z-soft);
    font-style: normal;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .mdb-btn[aria-pressed='true'] .mdb-count {
    background: rgb(255 255 255 / 0.26);
  }
  /* Une action détectée : deux battements, puis rien — pas d'animation sans
     fin pendant la réunion (batterie, cf. .rec-mic-ring autrefois). */
  .mdb-flash {
    animation: mdb-flash 0.7s ease-out 2;
  }
  @keyframes mdb-flash {
    0% {
      box-shadow: 0 0 0 0 color-mix(in srgb, var(--brand) 45%, transparent);
    }
    100% {
      box-shadow: 0 0 0 9px color-mix(in srgb, var(--brand) 0%, transparent);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mdb-flash {
      animation: none;
    }
  }
  @media (max-width: 768px) {
    .mdb {
      display: none;
    }
  }
</style>
