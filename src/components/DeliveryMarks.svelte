<script>
  /**
   * Témoins d'envoi d'une ligne de l'historique : enveloppe cochée si le résumé
   * est parti par mail, dossier coché s'il a été déposé — à la couleur du tag
   * quand sa règle a choisi les destinataires ou le dossier, gris sinon. Rien
   * d'envoyé : rien d'affiché, la ligne reste celle d'avant.
   *
   * Le champ `delivery` est posé par le serveur après un envoi ou un dépôt
   * réussi (services/api/lib/actions/delivery.js) ; les réunions envoyées avant
   * lui n'en ont pas.
   *
   * Au survol des icônes, une bulle donne le détail (DeliveryLines). Même
   * habillage et même placement que ConfigAlertDot : téléportée dans <body>
   * (la colonne défile, le tiroir mobile est transformé), au-dessus, dessous
   * faute de place. Pas de survol au doigt : le même détail ouvre le menu ⋯
   * (Sidebar). Le lecteur d'écran lit le texte masqué, dans la ligne.
   */
  import { tick } from 'svelte';
  import { uiText, currentLanguageStore } from '../store.js';
  import { tagsById, tagColors, tagColorVars } from '../stores/tags.js';
  import { deliveryMarks } from '../utils/deliveryMarks.js';
  import { portal } from '../utils/portal.js';
  import DeliveryIcon from './DeliveryIcon.svelte';
  import DeliveryLines from './DeliveryLines.svelte';

  /** @type {{email?: object, storage?: object}|null|undefined} */
  export let delivery = null;

  const GAP = 9;
  const MARGIN = 8;

  let anchor;
  let bubble;
  let open = false;
  let placed = false;
  let below = false;
  let left = 0;
  let top = 0;
  let arrowX = 0;

  $: marks =
    ($tagColors,
    deliveryMarks(delivery, {
      tagsById: $tagsById,
      texts: $uiText.sidebar.delivery,
      lang: $currentLanguageStore,
    }).map((mark) => ({ ...mark, color: mark.tag ? tagColorVars(mark.tag.color).dot : '' })));
  $: spoken = marks.map((mark) => `${mark.title}. ${mark.detail}.`).join(' ');

  const canHover = () => !!window.matchMedia?.('(hover: hover)').matches;

  async function show() {
    if (!marks.length || open || !canHover()) return;
    placed = false;
    open = true;
    await tick();
    place();
  }

  function hide() {
    open = false;
  }

  /** Centrée sur les icônes, gardée dans l'écran ; dessous s'il n'y a pas la place au-dessus. */
  function place() {
    if (!anchor || !bubble) return;
    const box = bubble.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    const centre = rect.left + rect.width / 2;
    left = Math.min(
      Math.max(centre - box.width / 2, MARGIN),
      window.innerWidth - box.width - MARGIN,
    );
    below = rect.top - box.height - GAP < MARGIN;
    top = below ? rect.bottom + GAP : rect.top - box.height - GAP;
    arrowX = Math.min(Math.max(centre - left, 12), box.width - 12);
    placed = true;
  }
</script>

<svelte:window on:scroll|capture={hide} on:resize={hide} />

{#if marks.length}
  <span
    class="dm"
    bind:this={anchor}
    on:mouseenter={show}
    on:mouseleave={hide}
    on:click={hide}
    role="presentation"
  >
    {#each marks as mark (mark.channel)}
      <DeliveryIcon channel={mark.channel} color={mark.color} />
    {/each}
    <span class="dm-sr">{spoken}</span>
  </span>

  {#if open}
    <div
      use:portal
      bind:this={bubble}
      class="dm-bubble"
      class:dm-below={below}
      class:dm-placed={placed}
      style="left: {left}px; top: {top}px; --dm-arrow-x: {arrowX}px;"
      aria-hidden="true"
    >
      <DeliveryLines {delivery} />
    </div>
  {/if}
{/if}

<style>
  .dm {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .dm-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }

  /* Habillage de ConfigAlertDot et InfoHint : carte blanche, filet, ombre douce. */
  .dm-bubble {
    --di-ring: var(--surface);
    position: fixed;
    z-index: 10005;
    box-sizing: border-box;
    width: max-content;
    max-width: min(280px, calc(100vw - 16px));
    padding: 10px 12px;
    background: var(--surface);
    border: 1px solid var(--mb-border-subtle);
    border-radius: 10px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.12);
    font-family: 'Lexend', sans-serif;
    font-size: 12px;
    line-height: 1.45;
    text-align: left;
    pointer-events: none;
    visibility: hidden;
  }
  .dm-placed {
    visibility: visible;
    animation: dm-in 0.15s ease-out;
  }
  .dm-bubble::after {
    content: '';
    position: absolute;
    left: calc(var(--dm-arrow-x) - 5px);
    bottom: -6px;
    width: 10px;
    height: 10px;
    background: var(--surface);
    border-right: 1px solid var(--mb-border-subtle);
    border-bottom: 1px solid var(--mb-border-subtle);
    transform: rotate(45deg);
  }
  .dm-below::after {
    bottom: auto;
    top: -6px;
    transform: rotate(225deg);
  }
  @keyframes dm-in {
    from {
      opacity: 0;
      transform: translateY(2px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dm-placed {
      animation: none;
    }
  }
</style>
