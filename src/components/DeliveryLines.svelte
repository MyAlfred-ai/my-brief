<script>
  /**
   * Le détail des témoins d'envoi d'une réunion, une ligne par geste : quand,
   * à qui ou dans quel dossier, et si c'est la règle du tag qui a servi.
   *
   * Deux emplacements, un seul rendu : la bulle des témoins au survol
   * (DeliveryMarks) et le haut du menu ⋯ de la ligne (Sidebar) — le seul accès
   * au doigt, où rien ne se survole. Les phrases viennent de
   * utils/deliveryMarks.js.
   */
  import { uiText, currentLanguageStore } from '../store.js';
  import { tagsById, tagColors, tagColorVars } from '../stores/tags.js';
  import { deliveryMarks } from '../utils/deliveryMarks.js';
  import DeliveryIcon from './DeliveryIcon.svelte';

  /** @type {{email?: object, storage?: object}|null|undefined} */
  export let delivery = null;

  // $tagColors en dépendance explicite : tagColorVars lit son store de façon
  // impérative (même raison que TagChip).
  $: lines =
    ($tagColors,
    deliveryMarks(delivery, {
      tagsById: $tagsById,
      texts: $uiText.sidebar.delivery,
      lang: $currentLanguageStore,
    }).map((mark) => ({ ...mark, color: mark.tag ? tagColorVars(mark.tag.color).dot : '' })));
</script>

{#if lines.length}
  <ul class="dl">
    {#each lines as line (line.channel)}
      <li class="dl-line">
        <DeliveryIcon channel={line.channel} color={line.color} />
        <span class="dl-text">
          <span class="dl-title">{line.title}</span>
          <span class="dl-detail">{line.detail}</span>
        </span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .dl {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .dl-line {
    display: grid;
    grid-template-columns: 14px minmax(0, 1fr);
    gap: 9px;
    align-items: start;
  }
  /* L'icône s'aligne sur la première ligne de texte (12 px × 1,45). */
  .dl-line :global(.di) {
    margin-top: 2px;
  }
  .dl-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .dl-title {
    color: var(--ink);
    font-weight: 500;
  }
  .dl-detail {
    color: var(--ink-muted);
    overflow-wrap: anywhere;
  }
</style>
