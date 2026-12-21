<script>
  /**
   * L'en-tête de la réunion en direct : la durée qui avance (et « En pause »),
   * le titre de la réunion et son tag, puis les trois boutons de la zone de
   * droite — Actions, Notes, Alfred (MeetingDrawerButtons, ordinateur seulement).
   *
   * La durée est écrite par App.svelte dans `#timerDisplay` à chaque seconde,
   * hors réactivité (mise à jour du DOM, comme avant) : ce composant n'a pas à
   * se redessiner chaque seconde. La pastille est fixe — rouge en direct,
   * grise en pause : pas d'animation sans fin pendant une réunion, c'est la
   * batterie du téléphone qui paierait.
   *
   * Le tag se pose dès l'enregistrement : tant que la réunion n'a pas
   * d'identifiant, App le garde en attente (handleRecordingTagPick).
   */
  import { uiText } from '../store.js';
  import TagSelect from './TagSelect.svelte';
  import MeetingDrawerButtons from './MeetingDrawerButtons.svelte';
  import { trackMeetingHead } from '../stores/meetingDrawer.js';

  export let paused = false;
  /** Titre de la réunion en cours ; à défaut, « Enregistrement en cours… ». */
  export let title = '';
  export let meetingId = null;
  export let tagId = null;
  export let onPickTag = null;
  export let onTagError = () => {};
  export let actionsCount = 0;
  export let flash = false;

  $: heading = (title || '').trim() || $uiText.nativeRecording.notifBody;
</script>

<header class="lvh" class:lvh-paused={paused} use:trackMeetingHead>
  <span class="lvh-time">
    <i class="lvh-dot" aria-hidden="true"></i>
    <span id="timerDisplay">00:00</span>
    {#if paused}<span class="lvh-state">{$uiText.meetingBar.pausedShort}</span>{/if}
  </span>
  <span class="lvh-title" title={heading}>{heading}</span>
  <TagSelect {meetingId} {tagId} onPick={onPickTag} onError={onTagError} />
  <MeetingDrawerButtons {actionsCount} {flash} alfred="live" />
</header>

<style>
  /* Étroit (tiroir rangé à côté, fenêtre réduite) : les boutons du tiroir
     passent à la ligne plutôt que de pousser la colonne hors de sa place. */
  .lvh {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
    min-height: 68px;
    padding: 12px 20px;
    border-bottom: 1px solid var(--mb-border-default);
  }
  .lvh-time {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 9px;
    font-family: 'Lexend', sans-serif;
    font-size: 15px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }
  .lvh-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--danger-strong);
  }
  .lvh-paused .lvh-dot {
    background: var(--ink-muted);
  }
  .lvh-state {
    font-weight: 400;
    color: var(--ink-soft);
  }
  .lvh-state::before {
    content: '· ';
  }
  .lvh-title {
    flex: 1 1 120px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: 'Lexend', sans-serif;
    font-size: 14.5px;
    color: var(--ink-soft);
  }
  /* À droite, y compris quand ils passent à la ligne. */
  .lvh :global(.mdb) {
    margin-left: auto;
  }
  /* Libellé de tag long : borné, la durée et le titre restent lisibles
     (l'ellipse est dans TagChip). */
  .lvh :global(.ts-btn) {
    max-width: min(32vw, 200px);
  }
  @media (max-width: 768px) {
    .lvh {
      min-height: 0;
      gap: 10px;
      padding: 12px 14px;
    }
    .lvh-time {
      font-size: 14px;
    }
    .lvh-title {
      font-size: 13.5px;
    }
  }
</style>
