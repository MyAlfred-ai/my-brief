<script>
  /**
   * L'en-tête d'une réunion ouverte (rouverte depuis « Mes réunions », ou
   * tout juste terminée) : le titre et, en face, les boutons de la zone de
   * droite — Actions, Notes et, s'il est intervenu, Alfred ; dessous, le jour
   * et l'heure, la durée, les participants qu'on sait nommer, les témoins
   * d'envoi.
   *
   * Il est AU-DESSUS du document, pas dedans (décision du 2026-12-16) : c'est
   * la place de l'en-tête du direct (LiveHeader). Dans la carte du document,
   * il rétrécissait avec elle quand la zone s'ouvrait — le bouton qu'on venait
   * de cliquer partait 400 px à gauche, et le titre passait sur deux lignes.
   * Ici il garde toute la largeur : les boutons ne bougent pas, la zone
   * s'ouvre dessous (stores/meetingDrawer.js, `trackMeetingHead`).
   *
   * Pas de retour à la liste : elle reste affichée dans la colonne de gauche
   * (SidebarMeetings, maquette C du 2026-12-15).
   *
   * Avant lui, rien ne disait à l'écran QUELLE réunion était ouverte : le
   * titre n'apparaissait que dans la liste de gauche (maquette « studio »,
   * 2026-12-13).
   *
   * Il ne défile pas avec le document. Compact pour cela — trois lignes au
   * plus.
   */
  import { uiText, currentLanguageStore } from '../store.js';
  import { auth } from '../stores/auth.js';
  import { historyItemDate } from '../utils/historyTitle.js';
  import { meetingDurationLabel, meetingParticipants } from '../utils/meetingHeader.js';
  import DeliveryMarks from './DeliveryMarks.svelte';
  import MeetingDrawerButtons from './MeetingDrawerButtons.svelte';
  import { trackMeetingHead } from '../stores/meetingDrawer.js';
  import { aiHelpEnded, aiHelpHistoryItems } from '../stores/aiHelp.js';
  import IconPeople from '~icons/solar/users-group-rounded-linear';

  /** L'élément d'historique de la réunion (currentHistoryItem), ou null. */
  export let meeting = null;
  /** La transcription chargée : les participants s'y lisent. */
  export let transcript = [];
  export let actionsCount = 0;
  export let flash = false;

  $: T = $uiText.meetingHead;
  $: title = (meeting?.title || '').trim();
  $: date = historyItemDate(meeting);
  $: dateFormat = new Intl.DateTimeFormat($currentLanguageStore === 'en' ? 'en-GB' : 'fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date && date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
  $: when = date ? capitalize(dateFormat.format(date)) : '';
  $: duration = meetingDurationLabel(meeting?.meetingDuration, T);
  $: people = meetingParticipants(transcript, $auth.user?.name);
  // Alfred a parlé pendant cette réunion : son bouton, pour le relire.
  $: told = aiHelpHistoryItems(meeting, $aiHelpEnded).length > 0;

  function capitalize(text) {
    return text ? text[0].toUpperCase() + text.slice(1) : text;
  }
</script>

<header class="mh" use:trackMeetingHead>
  <div class="mh-bar">
    {#if title}
      <h1 class="mh-title">{title}</h1>
    {/if}
    <MeetingDrawerButtons {actionsCount} {flash} alfred={told ? 'history' : false} />
  </div>
  {#if when || duration || people.length || meeting?.delivery}
    <p class="mh-meta">
      {#if when}<time datetime={date.toISOString()}>{when}</time>{/if}
      {#if duration}<span>{duration}</span>{/if}
      {#if people.length}
        <span class="mh-people" title={T.participants}>
          <IconPeople width="16" height="16" aria-label={T.participants} role="img" />
          {people.join(', ')}
        </span>
      {/if}
      {#if meeting?.delivery}<DeliveryMarks delivery={meeting.delivery} />{/if}
    </p>
  {/if}
</header>

<style>
  /* Posé sur la page, comme l'en-tête du direct ; le document vient dessous. */
  .mh {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 12px;
    padding: 6px 20px 12px;
    border-bottom: 1px solid var(--mb-border-default);
  }
  /* Étroit, les boutons passent sous le titre plutôt que de l'écraser. */
  .mh-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px 12px;
    min-height: 40px;
  }
  .mh-title {
    flex: 1 1 240px;
    min-width: 0;
    margin: 0;
    font-family: 'Lexend', sans-serif;
    font-size: 22px;
    font-weight: 600;
    line-height: 1.25;
    color: var(--ink);
    /* Deux lignes au plus : l'en-tête ne défile pas. */
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .mh-meta {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
    font-size: 13.5px;
    color: var(--ink-muted);
  }
  .mh-people {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  @media (max-width: 768px) {
    .mh {
      margin-bottom: 8px;
      padding: 2px 6px 8px;
    }
    .mh-title {
      font-size: 19px;
    }
  }
</style>
