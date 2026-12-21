<script>
  /**
   * Menu du clic droit sur un tag — où qu'il s'affiche (en-tête de la
   * réunion, pastille de l'historique, filtre). Monté par TagQuickEdit, ouvert
   * par `openTagMenu` (stores/tagQuickEdit.js).
   *
   * En tête, ce qu'on change le plus souvent sans y penser : la couleur et la
   * forme, en un clic, enregistrées aussitôt (les pastilles de la fiche,
   * TagPastillePopover en mode `embedded`). Le menu reste ouvert : on voit la
   * pastille changer partout derrière, et on peut essayer une autre teinte.
   * Puis les raccourcis vers la fiche en panneau latéral — chacun l'ouvre
   * DIRECTEMENT sur ce qu'il nomme (le nom en saisie, le champ « Que doit
   * savoir l'IA ? ») — et « Voir ses conversations », qui pose le filtre de
   * l'historique.
   *
   * « Retirer de cette réunion » n'existe que si le menu vient d'une réunion
   * (`meetingId`) : depuis le filtre, il n'y a rien à retirer.
   *
   * Fermeture : un appui hors du menu (pointerdown — pas click : un Ctrl+clic
   * sur Mac ouvre le menu sans toujours émettre de click, et le menu doit
   * survivre au geste qui l'a ouvert), Échap, ou un choix qui mène ailleurs.
   */
  import { tick } from 'svelte';
  import { uiText } from '../store.js';
  import { historyItems } from '../stores/history.js';
  import {
    tagsById,
    tagColors,
    tagShapes,
    tagColorVars,
    tagShapeClip,
    upsertTag,
    tagMeeting,
    TAG_SHAPE_FALLBACK,
  } from '../stores/tags.js';
  import { openTagFiche, closeTagMenu } from '../stores/tagQuickEdit.js';
  import { historyTagFilter } from '../stores/historyTagFilter.js';
  import { sidebarOpen } from '../stores/sidebar.js';
  import { showTagError } from '../utils/tagFeedback.js';
  import { fill } from '../utils/i18nFormat.js';
  import TagPastillePopover from './settings/TagPastillePopover.svelte';
  import IconPen from '~icons/solar/pen-linear';
  import IconContext from '~icons/solar/document-text-linear';
  import IconList from '~icons/solar/list-linear';
  import IconTuning from '~icons/solar/tuning-2-linear';
  import IconRemove from '~icons/solar/minus-circle-linear';

  /** @type {{tagId: string, meetingId: string|null, x: number, y: number}} */
  export let menu;

  let el;
  let left = menu.x;
  let top = menu.y;

  $: tag = $tagsById.get(menu.tagId) || null;
  // Le tag a disparu (supprimé depuis un autre onglet) : plus rien à montrer.
  $: if (!tag) closeTagMenu();

  $: q = $uiText.tagQuick;
  $: tp = $uiText.tagsPanel;
  $: solidColors = $tagColors.filter((slug) => !slug.includes('-'));
  $: count = $historyItems.reduce((n, it) => n + (it.tagId === menu.tagId ? 1 : 0), 0);
  $: countText =
    count === 0
      ? tp.taggedNone
      : count === 1
        ? tp.taggedOne
        : tp.taggedMany.replace('{n}', String(count));
  $: contextLength = (tag?.context || '').trim().length;
  $: contextHint = contextLength ? fill(q.contextChars, { n: contextLength }) : q.contextEmpty;
  // `$tagColors` / `$tagShapes` nommés : les helpers lisent leur store de
  // façon impérative (cf. TagChip).
  $: vars = ($tagColors, tagColorVars(tag?.color));
  $: clip = ($tagShapes, tagShapeClip(tag?.shape));

  /**
   * Calé dans la fenêtre sur sa taille RÉELLE, une fois rendu : un clic droit
   * près du bord droit ou du bas ouvre le menu vers l'intérieur. Rejoué à
   * chaque nouveau clic droit (même menu, autre point).
   */
  async function place(x, y) {
    left = x;
    top = y;
    await tick();
    const r = el?.getBoundingClientRect();
    if (!r) return;
    left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
    el.focus({ preventScroll: true });
  }
  $: place(menu.x, menu.y);

  async function pick(choice) {
    if (!tag) return;
    if (choice.color === tag.color && choice.shape === (tag.shape || TAG_SHAPE_FALLBACK)) return;
    // /tags/save n'est pas un patch : le corps complet, nom compris.
    const res = await upsertTag({
      id: tag.id,
      label: tag.label,
      color: choice.color,
      shape: choice.shape,
    });
    if (!res.ok) showTagError(res.error);
  }

  /** @param {import('../stores/tagQuickEdit.js').TagFicheFocus} focus */
  function fiche(focus) {
    openTagFiche(menu.tagId, focus);
  }

  /** « Voir ses conversations » : « Mes réunions », dans la colonne, filtrée
   *  sur le tag — la colonne s'ouvre si elle était repliée (rail, téléphone). */
  function seeMeetings() {
    historyTagFilter.set(menu.tagId);
    closeTagMenu();
    sidebarOpen.set(true);
  }

  async function untag() {
    const meetingId = menu.meetingId;
    closeTagMenu();
    const res = await tagMeeting(meetingId, null);
    if (!res.ok) showTagError(res.error);
  }

  function onPointerDown(event) {
    if (el && !el.contains(event.target)) closeTagMenu();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeTagMenu();
    }
  }
</script>

<svelte:window on:pointerdown={onPointerDown} on:keydown={onKey} on:resize={closeTagMenu} />

{#if tag}
  <div
    class="tgm"
    bind:this={el}
    role="dialog"
    aria-label={fill(q.menuLabel, { tag: tag.label })}
    tabindex="-1"
    style="left: {left}px; top: {top}px; --tag-dot: {vars.dot}; --tag-soft: {vars.soft}; --tag-fill: {vars.fill}; --tag-shape: {clip}"
    on:contextmenu|preventDefault
  >
    <div class="tgm-head">
      <span class="tgm-badge" aria-hidden="true"><span class="tgm-shape"></span></span>
      <span class="tgm-title">
        <span class="tgm-name">{tag.label}</span>
        <span class="tgm-count">{countText}</span>
      </span>
    </div>

    <TagPastillePopover
      embedded
      color={tag.color}
      shape={tag.shape || TAG_SHAPE_FALLBACK}
      colors={solidColors}
      shapes={$tagShapes}
      texts={tp}
      onPick={pick}
      onMore={() => fiche('form')}
    />

    <div class="tgm-sep"></div>

    <div class="tgm-items" role="menu" aria-label={fill(q.menuLabel, { tag: tag.label })}>
      <button type="button" class="tgm-item" role="menuitem" on:click={() => fiche('rename')}>
        <IconPen width="15" height="15" aria-hidden="true" />
        {q.rename}
      </button>
      <button type="button" class="tgm-item" role="menuitem" on:click={() => fiche('context')}>
        <IconContext width="15" height="15" aria-hidden="true" />
        {q.context}
        <span class="tgm-aside">{contextHint}</span>
      </button>
      <button type="button" class="tgm-item" role="menuitem" on:click={seeMeetings}>
        <IconList width="15" height="15" aria-hidden="true" />
        {q.seeMeetings}
        <span class="tgm-aside">{count}</span>
      </button>
      <button type="button" class="tgm-item" role="menuitem" on:click={() => fiche('')}>
        <IconTuning width="15" height="15" aria-hidden="true" />
        {q.openFiche}
      </button>
      {#if menu.meetingId}
        <div class="tgm-sep" role="separator"></div>
        <button type="button" class="tgm-item tgm-danger" role="menuitem" on:click={untag}>
          <IconRemove width="15" height="15" aria-hidden="true" />
          {q.untag}
        </button>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Au-dessus des menus de la sidebar (9999) et du sélecteur de tag (10001) :
     un clic droit peut venir de l'un d'eux (filtre, ligne du sélecteur). */
  .tgm {
    position: fixed;
    z-index: 10002;
    display: flex;
    flex-direction: column;
    width: 300px;
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    overflow-y: auto;
    box-sizing: border-box;
    padding: 6px;
    border: 1px solid var(--line-strong);
    border-radius: 14px;
    background: var(--surface);
    box-shadow:
      0 10px 30px -8px rgb(var(--brand-rgb) / 0.25),
      0 4px 12px -2px rgba(0, 0, 0, 0.08);
    font-family: 'Lexend', sans-serif;
    outline: none;
    animation: tgm-pop 0.14s cubic-bezier(0.5, 0, 0.2, 1.2);
    transform-origin: top left;
  }
  @keyframes tgm-pop {
    from {
      opacity: 0;
      transform: scale(0.94);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  .tgm-head {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 8px;
  }
  .tgm-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--tag-soft);
  }
  .tgm-shape {
    width: 13px;
    height: 13px;
    background: var(--tag-fill);
    clip-path: var(--tag-shape);
  }
  .tgm-title {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .tgm-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }
  .tgm-count {
    font-size: 11.5px;
    color: var(--ink-muted);
  }
  .tgm-sep {
    flex-shrink: 0;
    height: 1px;
    margin: 4px 2px;
    background: var(--line);
  }
  .tgm-items {
    display: flex;
    flex-direction: column;
  }
  .tgm-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 10px;
    border: none;
    border-radius: 8px;
    background: none;
    font-family: inherit;
    font-size: 13px;
    color: var(--ink-soft);
    text-align: left;
    cursor: pointer;
    transition:
      background 0.12s,
      color 0.12s;
  }
  .tgm-item:hover,
  .tgm-item:focus-visible {
    background: var(--brand-secondary-soft-08);
    color: var(--ink);
  }
  .tgm-item:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }
  .tgm-aside {
    margin-left: auto;
    font-size: 11.5px;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .tgm-danger {
    color: var(--danger-text);
  }
  .tgm-danger:hover {
    background: var(--danger-bg);
    color: var(--danger-strong);
  }
  @media (pointer: coarse) {
    .tgm-item {
      min-height: 44px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .tgm {
      animation: none;
    }
  }
</style>
