<script>
  /**
   * « Mes réunions » — la liste, dans la colonne de gauche, sous « Accueil ».
   *
   * Historique. La liste a quitté la colonne au lot 2 de la nouvelle
   * interface pour une page à part : sur tous les écrans, enregistrement
   * compris, toutes les anciennes réunions, « c'était le fouillis ». La page
   * imposait un aller-retour par réunion — « pénible de naviguer » (équipe produit,
   * 2026-12-15, maquette C retenue). La liste revient ici, plus lisible
   * qu'avant : chaque ligne est un bouton. Le fouillis se règle autrement :
   * pendant un enregistrement (`folded`), la liste se replie derrière une
   * seule entrée.
   *
   * « Le fil » (2026-12-16, maquette A retenue par l'équipe produit : « pas très lisible
   * et un peu fouillis »). Titre, pastille de tag et état pesaient pareil, la
   * date était dite deux fois. Désormais une seule encre forte, le titre :
   *   - QUAND en marge — l'heure sous « Aujourd'hui » et « Hier », le jour
   *     ensuite (utils/historyGroups.js, utils/meetingLibrary.js) ;
   *   - le tag réduit à son point, sur un fil qui relie les réunions d'un
   *     groupe ; son nom en gris, avec la durée ;
   *   - seul « À rédiger » s'écrit. « Prêt à envoyer » a disparu : pour qui
   *     n'envoie pas depuis MyBrief, il restait sur chaque ligne, pour
   *     toujours. Une réunion envoyée garde ses témoins d'envoi ;
   *   - une réunion sans titre s'écrit « Réunion sans titre » (`untitled`,
   *     stores/history.js) au lieu de répéter sa date.
   *
   * Recherche : titre et nom du tag dans la liste déjà chargée (instantané),
   * transcription et compte rendu par le serveur après une pause de frappe
   * (GET /history/search, stores/history.js → searchMeetings). Un résultat du
   * serveur montre son extrait sous la ligne, l'occurrence marquée.
   *
   * Tag : un menu — tous, chaque tag avec son nombre de réunions, « Sans
   * tag ». Le choix est persisté (`historyTagFilter`) ; « Voir ses
   * conversations » du menu d'un tag le pose aussi.
   *
   * Une ligne : un seul bouton, qui ouvre la réunion. Son menu ⋯ (et le clic
   * droit) : détail des envois, Renommer, Tag, Modifier le tag, Supprimer.
   * IDENTITÉ : tout geste remonte un meetingId, jamais une position — la
   * liste affichée est filtrée (cf. stores/history.js).
   *
   * Pas de logique de réunion ici : ouvrir remonte à App (`onOpen`), qui sait
   * revenir au direct ; supprimer passe par la confirmation que monte App
   * (stores/history.js → requestMeetingDelete).
   */
  import { tick, onDestroy } from 'svelte';
  import { uiText, currentLanguageStore } from '../store.js';
  import {
    historyItems,
    selectedMeetingId,
    isLoadingHistory,
    renameMeeting,
    meetingIdOf,
    searchMeetings,
    requestMeetingDelete,
  } from '../stores/history.js';
  import { tags, tagsById, tagMeeting } from '../stores/tags.js';
  import { historyTagFilter, UNTAGGED } from '../stores/historyTagFilter.js';
  import { openTagFiche, openTagMenu } from '../stores/tagQuickEdit.js';
  import { openPanel } from '../stores/panels.js';
  import {
    isRecordingStore as isRecording,
    isPausedStore as isPaused,
    liveMeetingIdStore,
  } from '../stores/recording.js';
  import { generatingMeetingIds } from '../stores/summaryGeneration.js';
  import {
    meetingState,
    filterMeetings,
    libraryCounts,
    activeTagOf,
    excerptParts,
    meetingWhen,
    meetingMeta,
  } from '../utils/meetingLibrary.js';
  import { meetingDurationLabel } from '../utils/meetingHeader.js';
  import { groupHistory } from '../utils/historyGroups.js';
  import { historyItemDate } from '../utils/historyTitle.js';
  import { fill } from '../utils/i18nFormat.js';
  import { showTagError } from '../utils/tagFeedback.js';
  import { portal } from '../utils/portal.js';
  import TagChip from './TagChip.svelte';
  import TagPicker from './TagPicker.svelte';
  import DeliveryMarks from './DeliveryMarks.svelte';
  import DeliveryLines from './DeliveryLines.svelte';
  import SparkleIcon from './icons/SparkleIcon.svelte';
  import IconSearch from '~icons/solar/magnifer-linear';
  import IconPen from '~icons/solar/pen-linear';
  import IconTrash from '~icons/solar/trash-bin-trash-linear';
  import IconTag from '~icons/solar/tag-linear';
  import IconChevron from '~icons/solar/alt-arrow-right-linear';
  import IconChevronDown from '~icons/solar/alt-arrow-down-linear';
  import IconDots from '~icons/solar/menu-dots-bold';
  import IconMeetings from '~icons/solar/history-linear';

  /** @type {(meetingId: string) => void} ouvrir (App : archive, ou retour au direct) */
  export let onOpen = () => {};
  /** Un enregistrement est en cours : la liste se replie derrière une entrée. */
  export let folded = false;

  /** Pause de frappe avant d'interroger le serveur. */
  const SEARCH_DELAY_MS = 350;
  const SEARCH_MIN_CHARS = 2;

  $: T = $uiText.library;
  $: S = $uiText.sidebar;
  /** Les gabarits de durée (« {m} min ») sont ceux de l'en-tête d'une réunion. */
  $: H = $uiText.meetingHead;

  // ── Repli pendant l'enregistrement ────────────────────────────────────────
  // Déplié à la main, le reste jusqu'à la fin de l'enregistrement.
  let unfolded = false;
  $: if (!folded) unfolded = false;
  $: showList = !folded || unfolded;

  let searchInput;
  /** Rail replié : son icône déplie la colonne puis demande la recherche. */
  export async function focusSearch() {
    unfolded = true;
    await tick();
    searchInput?.focus();
  }

  // ── Recherche ─────────────────────────────────────────────────────────────
  let query = '';
  /** @type {Map<string, {source: string, excerpt: object}>} */
  let contentHits = new Map();
  /** 'idle' | 'busy' | 'failed' */
  let contentSearch = 'idle';
  let searchTimer = null;
  let searchSeq = 0;

  $: scheduleContentSearch(query);
  function scheduleContentSearch(value) {
    clearTimeout(searchTimer);
    const wanted = value.trim();
    searchSeq += 1;
    if (wanted.length < SEARCH_MIN_CHARS) {
      contentHits = new Map();
      contentSearch = 'idle';
      return;
    }
    contentSearch = 'busy';
    const seq = searchSeq;
    searchTimer = setTimeout(async () => {
      const res = await searchMeetings(wanted);
      // Une frappe est arrivée entre-temps : cette réponse ne vaut plus rien.
      if (seq !== searchSeq) return;
      contentHits = res.ok ? res.hits : new Map();
      contentSearch = res.ok ? 'idle' : 'failed';
    }, SEARCH_DELAY_MS);
  }
  onDestroy(() => clearTimeout(searchTimer));

  // ── Filtre par tag ────────────────────────────────────────────────────────
  $: tagFilter = activeTagOf($historyTagFilter, $tagsById);
  $: filters = { query, tag: tagFilter, tagsById: $tagsById, contentHits };
  $: shown = filterMeetings($historyItems, filters);
  $: counts = libraryCounts($historyItems, filters);
  $: groups = groupHistory(shown, $currentLanguageStore, S);
  $: filtering = !!query.trim() || !!tagFilter;
  $: currentTag = (tagFilter && tagFilter !== UNTAGGED && $tagsById.get(tagFilter)) || null;
  // Le tag est PERSISTÉ : il peut tronquer la liste des jours plus tard, sans
  // geste récent qui l'explique. Il dit ce qu'il cache, avec la sortie.
  $: hiddenByFilter = tagFilter
    ? $historyItems.length - filterMeetings($historyItems, { ...filters, query: '' }).length
    : 0;

  let tagMenuOpen = false;
  function pickTag(value) {
    historyTagFilter.set(value);
    tagMenuOpen = false;
  }
  function showAll() {
    query = '';
    historyTagFilter.set('');
  }

  // ── Lignes ────────────────────────────────────────────────────────────────
  /** La réunion qui enregistre (l'identifiant seul traîne après l'arrêt). */
  $: liveId = $isRecording || $isPaused ? $liveMeetingIdStore : null;

  // ── Renommer ──────────────────────────────────────────────────────────────
  let renamingId = null;
  let renameValue = '';
  let renameInput;

  async function startRename(id) {
    const item = $historyItems.find((m) => meetingIdOf(m) === id);
    closeMenu();
    if (!item) return;
    renamingId = id;
    renameValue = item.title || '';
    await tick();
    renameInput?.focus();
    renameInput?.select();
  }
  function commitRename() {
    if (!renamingId) return;
    const trimmed = renameValue.trim();
    if (trimmed) renameMeeting(renamingId, trimmed);
    renamingId = null;
  }
  function renameKey(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      renamingId = null;
    }
  }

  // ── Menu ⋯ (et clic droit) ────────────────────────────────────────────────
  let menuOpen = false;
  let menuId = null;
  let menuX = 0;
  let menuY = 0;
  let menuTagView = false;
  $: menuItem = menuOpen ? $historyItems.find((m) => meetingIdOf(m) === menuId) || null : null;
  $: menuTag = (menuItem && $tagsById.get(menuItem.tagId)) || null;

  function openMenu(event, id) {
    event.preventDefault();
    event.stopPropagation();
    tagMenuOpen = false;
    menuId = id;
    menuTagView = false;
    const item = $historyItems.find((m) => meetingIdOf(m) === id);
    // Place réservée au plus grand des deux contenus (sélecteur de tag), plus
    // le détail des envois en tête.
    const menuW = item?.delivery ? 280 : 240;
    const menuH = 320 + (item?.delivery ? 100 : 0);
    let x = event.clientX;
    let y = event.clientY;
    // Activation clavier du bouton ⋯ : pas de coordonnées, on ancre sur lui.
    if (!x && !y && event.currentTarget?.getBoundingClientRect) {
      const rect = event.currentTarget.getBoundingClientRect();
      x = rect.left;
      y = rect.bottom;
    }
    menuX = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
    menuY = Math.max(8, Math.min(y, window.innerHeight - menuH - 8));
    menuOpen = true;
  }
  function closeMenu() {
    menuOpen = false;
    menuId = null;
    menuTagView = false;
  }
  async function pickTagFromMenu(tagId) {
    const id = menuId;
    closeMenu();
    if (!id) return;
    const res = await tagMeeting(id, tagId);
    if (!res.ok) showTagError(res.error);
  }
  function ficheFromMenu(tagId) {
    closeMenu();
    openTagFiche(tagId);
  }
  function deleteFromMenu() {
    const id = menuId;
    closeMenu();
    if (id) requestMeetingDelete(id);
  }

  function closePopovers() {
    if (menuOpen) closeMenu();
    tagMenuOpen = false;
  }
</script>

<svelte:window
  on:click={closePopovers}
  on:keydown={(event) => event.key === 'Escape' && closePopovers()}
/>

<section class="sm" aria-label={S.meetings}>
  {#if folded}
    <!-- Pendant l'enregistrement : une entrée, la liste derrière. -->
    <button
      type="button"
      class="sm-fold"
      aria-expanded={showList}
      on:click={() => (unfolded = !unfolded)}
    >
      <IconMeetings width="16" height="16" aria-hidden="true" class="sm-fold-icon" />
      <span class="sm-fold-label">{S.meetings}</span>
      {#if $historyItems.length > 0}<span class="sm-n">{$historyItems.length}</span>{/if}
      <IconChevronDown width="14" height="14" aria-hidden="true" class="sm-fold-chevron" />
    </button>
  {/if}

  {#if showList}
    <div class="sm-filters">
      <!-- Un seul champ : chercher, et filtrer par tag sans changer de ligne. -->
      <div class="sm-field">
        <label class="sm-search">
          <IconSearch width="15" height="15" aria-hidden="true" />
          <span class="sm-sr">{T.searchLabel}</span>
          <input
            type="search"
            bind:this={searchInput}
            bind:value={query}
            placeholder={T.searchPlaceholder}
            autocomplete="off"
            spellcheck="false"
          />
        </label>
        {#if $tags.length > 0}
          <span class="sm-field-rule" aria-hidden="true"></span>
          <button
            type="button"
            class="sm-tagbtn"
            class:sm-tagbtn-on={!!tagFilter}
            aria-haspopup="menu"
            aria-expanded={tagMenuOpen}
            aria-label={fill(T.tagsLabel, {
              tag: currentTag ? currentTag.label : tagFilter === UNTAGGED ? T.untagged : T.allTags,
            })}
            on:click|stopPropagation={() => {
              if (menuOpen) closeMenu();
              tagMenuOpen = !tagMenuOpen;
            }}
          >
            {#if currentTag}
              <TagChip tag={currentTag} compact />
              <span class="sm-tagbtn-label">{currentTag.label}</span>
            {:else if tagFilter === UNTAGGED}
              <span class="sm-none-dot" aria-hidden="true"></span>
              <span class="sm-tagbtn-label">{T.untagged}</span>
            {:else}
              <span class="sm-all-dot" aria-hidden="true"></span>
              <span class="sm-tagbtn-label">{T.tags}</span>
            {/if}
            <IconChevronDown width="14" height="14" aria-hidden="true" class="sm-tagbtn-chevron" />
          </button>
        {/if}
      </div>

      {#if tagMenuOpen}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div class="sm-tagmenu" role="menu" tabindex="-1" on:click|stopPropagation>
          <button
            type="button"
            class="sm-tagopt"
            role="menuitemradio"
            aria-checked={!tagFilter}
            on:click={() => pickTag('')}
          >
            <span class="sm-all-dot" aria-hidden="true"></span>
            <span class="sm-tagopt-label">{T.allTags}</span>
            <span class="sm-n">{counts.all}</span>
            <span class="sm-tagopt-check" aria-hidden="true"
              >{#if !tagFilter}<svg width="14" height="14" viewBox="0 0 24 24"
                  ><path
                    d="m5 12.5 4.5 4.5L19 7.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  /></svg
                >{/if}</span
            >
          </button>
          {#each $tags as tag (tag.id)}
            <button
              type="button"
              class="sm-tagopt"
              role="menuitemradio"
              aria-checked={tagFilter === tag.id}
              on:click={() => pickTag(tag.id)}
              on:contextmenu={(event) => openTagMenu(event, tag.id, null)}
            >
              <span class="sm-tagopt-label"><TagChip {tag} /></span>
              <span class="sm-n">{counts.tags.get(tag.id) || 0}</span>
              <span class="sm-tagopt-check" aria-hidden="true"
                >{#if tagFilter === tag.id}<svg width="14" height="14" viewBox="0 0 24 24"
                    ><path
                      d="m5 12.5 4.5 4.5L19 7.5"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    /></svg
                  >{/if}</span
              >
            </button>
          {/each}
          <button
            type="button"
            class="sm-tagopt"
            role="menuitemradio"
            aria-checked={tagFilter === UNTAGGED}
            on:click={() => pickTag(UNTAGGED)}
          >
            <span class="sm-none-dot" aria-hidden="true"></span>
            <span class="sm-tagopt-label">{T.untagged}</span>
            <span class="sm-n">{counts.untagged}</span>
            <span class="sm-tagopt-check" aria-hidden="true"
              >{#if tagFilter === UNTAGGED}<svg width="14" height="14" viewBox="0 0 24 24"
                  ><path
                    d="m5 12.5 4.5 4.5L19 7.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  /></svg
                >{/if}</span
            >
          </button>
        </div>
      {/if}
    </div>

    <p class="sm-note" role="status" aria-live="polite">
      {#if contentSearch === 'busy'}{T.searching}{:else if contentSearch === 'failed'}{T.searchFailed}{/if}
    </p>

    {#if hiddenByFilter > 0 && shown.length > 0}
      <p class="sm-hidden">
        {hiddenByFilter === 1 ? S.filterHiddenOne : fill(S.filterHiddenMany, { n: hiddenByFilter })}
        <button type="button" class="sm-link" on:click={showAll}>{T.showAll}</button>
      </p>
    {/if}

    <div class="sm-list">
      {#if $isLoadingHistory && $historyItems.length === 0}
        <p class="sm-empty" role="status">{T.loading}</p>
      {:else if $historyItems.length === 0}
        <p class="sm-empty">{T.empty}</p>
      {:else if shown.length === 0}
        <div class="sm-empty">
          <p>{T.noMatch}</p>
          {#if filtering}
            <button type="button" class="sm-link" on:click={showAll}>{T.showAll}</button>
          {/if}
        </div>
      {:else}
        {#each groups as group (group.key)}
          <h2 class="sm-group">{group.label}</h2>
          {#each group.meetings as item, index (meetingIdOf(item) || shown.indexOf(item))}
            {@const id = meetingIdOf(item)}
            {@const rowTag = (item.tagId && $tagsById.get(item.tagId)) || null}
            {@const status = meetingState(item)}
            {@const hit = id != null ? contentHits.get(id) : null}
            {@const writing = id != null && $generatingMeetingIds.has(id)}
            {@const live = id != null && id === liveId}
            {@const open = id != null && $selectedMeetingId === id}
            {@const meta = meetingMeta(item, {
              tag: rowTag,
              groupKey: group.key,
              lang: $currentLanguageStore,
              duration: meetingDurationLabel(item.meetingDuration, H),
            })}
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div
              class="sm-row"
              class:sm-row-open={open}
              class:sm-row-first={index === 0}
              class:sm-row-last={index === group.meetings.length - 1}
              on:contextmenu={(event) => id != null && openMenu(event, id)}
            >
              {#if renamingId != null && renamingId === id}
                <input
                  class="sm-rename"
                  bind:this={renameInput}
                  bind:value={renameValue}
                  on:keydown={renameKey}
                  on:blur={commitRename}
                  maxlength="120"
                  aria-label={S.rename}
                />
              {:else}
                <!-- Le fil : QUAND en marge, le tag en point sur le fil, QUOI,
                     puis ce qui reste à faire. Une seule encre forte : le titre. -->
                <button
                  type="button"
                  class="sm-open"
                  aria-current={open ? 'page' : undefined}
                  on:click={() => id != null && onOpen(id)}
                >
                  <time class="sm-when" datetime={historyItemDate(item)?.toISOString() || null}
                    >{meetingWhen(item, group.key, $currentLanguageStore)}</time
                  >
                  <span class="sm-rail" aria-hidden="true">
                    {#if rowTag}<TagChip tag={rowTag} compact />{:else}<span class="sm-notag"
                      ></span>{/if}
                  </span>
                  <span class="sm-body">
                    <span class="sm-line sm-head">
                      <span class="sm-name" class:sm-name-none={item.untitled}
                        >{item.untitled ? T.noTitle : item.title || S.defaultMeetingTitle}</span
                      >
                      {#if item.titlePending}
                        <span class="sm-naming" role="img" aria-label={S.titlePending}>
                          <SparkleIcon />
                        </span>
                      {/if}
                    </span>
                    <span class="sm-line sm-sub">
                      <span class="sm-meta">{meta}</span>
                      <span class="sm-status">
                        {#if live}
                          <span class="sm-live"
                            ><span class="sm-live-dot" aria-hidden="true"></span>{T.live}</span
                          >
                        {:else if writing}
                          <span class="sm-writing">{S.summaryWriting}</span>
                        {:else if status === 'draft'}
                          <span class="sm-state">{T.state.draft}</span>
                        {/if}
                        {#if item.delivery && !live}<DeliveryMarks delivery={item.delivery} />{/if}
                      </span>
                    </span>
                    {#if hit}
                      {@const parts = excerptParts(hit.excerpt)}
                      <span class="sm-excerpt">
                        <span class="sm-excerpt-src"
                          >{hit.source === 'summary' ? T.inSummary : T.inTranscript}</span
                        >
                        {parts.before}<mark>{parts.match}</mark>{parts.after}
                      </span>
                    {/if}
                  </span>
                </button>
                <button
                  type="button"
                  class="sm-more"
                  aria-label={$uiText.ariaLabels.openMenu}
                  aria-haspopup="menu"
                  on:click={(event) => id != null && openMenu(event, id)}
                >
                  <IconDots width="16" height="16" aria-hidden="true" />
                </button>
              {/if}
            </div>
          {/each}
        {/each}
      {/if}
    </div>
  {/if}
</section>

{#if menuOpen}
  <!-- Rendu dans <body> : sur téléphone, la colonne est un tiroir déplacé
       (transform) et rogné — le menu y était coupé à sa largeur. -->
  <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
  <div
    class="ctx-menu"
    style="left:{menuX}px;top:{menuY}px"
    use:portal
    on:click|stopPropagation
    role="menu"
  >
    {#if menuTagView}
      <button class="ctx-item ctx-item-back" on:click={() => (menuTagView = false)}>
        <IconChevron width="12" height="12" class="ctx-chevron-back" />
        {S.tagBack}
      </button>
      <div class="ctx-sep"></div>
      <TagPicker
        selectedId={menuItem?.tagId ?? null}
        onPick={pickTagFromMenu}
        onManage={() => {
          closeMenu();
          openPanel('config', 'tags');
        }}
        onFiche={ficheFromMenu}
      />
    {:else}
      {#if menuItem?.delivery}
        <div class="ctx-delivery"><DeliveryLines delivery={menuItem.delivery} /></div>
        <div class="ctx-sep"></div>
      {/if}
      <button class="ctx-item" role="menuitem" on:click={() => startRename(menuId)}>
        <IconPen width="14" height="14" />
        {S.rename}
      </button>
      <button class="ctx-item" role="menuitem" on:click={() => (menuTagView = true)}>
        <IconTag width="14" height="14" />
        {S.tagMenu}
        <IconChevron width="12" height="12" class="ctx-chevron" />
      </button>
      {#if menuTag}
        <button class="ctx-item" role="menuitem" on:click={() => ficheFromMenu(menuTag.id)}>
          <TagChip tag={menuTag} compact />
          <span class="ctx-label">{fill($uiText.tagQuick.editTag, { tag: menuTag.label })}</span>
        </button>
      {/if}
      <button class="ctx-item ctx-item-danger" role="menuitem" on:click={deleteFromMenu}>
        <IconTrash width="14" height="14" />
        {S.delete}
      </button>
    {/if}
  </div>
{/if}

<style>
  /* La colonne fait ~280 px. Une ligne se lit de gauche à droite : QUAND (la
     marge), le tag (un point sur le fil), QUOI (le titre, seule encre forte),
     puis en gris le détail et ce qui reste à faire. Tout le reste (renommer,
     tag, supprimer) est dans le menu ⋯. */
  .sm {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    margin-top: 10px;
  }
  .sm-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  /* Repliée pendant l'enregistrement : une entrée au pas de « Accueil ». */
  .sm-fold {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 32px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: none;
    color: var(--ink);
    font-family: inherit;
    font-size: 13.5px;
    text-align: left;
    cursor: pointer;
  }
  .sm-fold:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  .sm-fold :global(.sm-fold-icon) {
    flex-shrink: 0;
    color: var(--mb-orange);
  }
  .sm-fold-label {
    flex: 1;
    min-width: 0;
  }
  .sm-fold :global(.sm-fold-chevron) {
    color: var(--ink-muted);
    transition: transform 0.15s;
  }
  .sm-fold[aria-expanded='true'] :global(.sm-fold-chevron) {
    transform: rotate(180deg);
  }

  /* ── Recherche et tag ── */
  .sm-filters {
    position: relative;
    display: flex;
    gap: 6px;
    flex-shrink: 0;
    margin-top: 2px;
  }
  /* Un seul champ : la loupe et la saisie, un filet, le filtre de tag. */
  .sm-field {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    height: 38px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--surface);
    transition: border-color 0.15s;
  }
  .sm-field:focus-within {
    border-color: rgb(var(--brand-rgb) / 0.45);
  }
  .sm-search {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    height: 100%;
    padding: 0 6px 0 10px;
    color: var(--mb-text-placeholder);
  }
  .sm-search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: none;
    font-family: inherit;
    font-size: 13.5px;
    color: var(--ink);
  }
  .sm-search input::placeholder {
    color: var(--mb-text-placeholder);
    font-weight: 300;
  }
  .sm-field-rule {
    flex: none;
    width: 1px;
    height: 20px;
    background: var(--line-strong);
  }
  .sm-tagbtn {
    flex: none;
    max-width: 50%;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 100%;
    padding: 0 7px 0 9px;
    border: none;
    border-radius: 0 9px 9px 0;
    background: none;
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--ink);
    cursor: pointer;
    white-space: nowrap;
  }
  .sm-tagbtn:hover,
  .sm-tagbtn[aria-expanded='true'] {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  .sm-tagbtn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }
  .sm-tagbtn-on {
    font-weight: 600;
  }
  .sm-tagbtn-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sm-tagbtn :global(.tag-chip) {
    min-width: 0;
  }
  .sm-tagbtn :global(.sm-tagbtn-chevron) {
    flex-shrink: 0;
    color: var(--ink-muted);
  }
  .sm-all-dot,
  .sm-none-dot {
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .sm-all-dot {
    border: 1.5px solid var(--ink-faint);
  }
  .sm-none-dot {
    border: 1.5px dashed var(--ink-faint);
  }
  .sm-tagmenu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 30;
    max-height: min(360px, 60vh);
    overflow-y: auto;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow:
      0 10px 30px -8px rgb(var(--brand-rgb) / 0.25),
      0 4px 12px -2px rgba(0, 0, 0, 0.08);
  }
  .sm-tagopt {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: none;
    font-family: inherit;
    font-size: 13px;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .sm-tagopt:hover,
  .sm-tagopt:focus-visible {
    background: var(--surface-tint);
    outline: none;
  }
  .sm-tagopt[aria-checked='true'] {
    font-weight: 600;
  }
  .sm-tagopt-label {
    flex: 1;
    min-width: 0;
    display: flex;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sm-tagopt-check {
    width: 14px;
    display: inline-flex;
    color: var(--brand);
  }
  .sm-n {
    font-size: 12px;
    font-weight: 400;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }

  .sm-note {
    margin: 0;
    padding: 0 4px;
    font-size: 12px;
    color: var(--ink-muted);
  }
  .sm-note:not(:empty) {
    margin-top: 6px;
  }
  .sm-hidden {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
    margin: 6px 0 0;
    padding: 0 4px;
    font-size: 12px;
    color: var(--ink-soft);
  }
  .sm-link {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: var(--brand-text);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* ── La liste ── */
  .sm-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    margin: 2px -6px 0;
    padding: 0 6px 12px;
  }
  .sm-group {
    margin: 12px 0 2px;
    padding-left: 10px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink-muted);
  }
  .sm-row {
    position: relative;
  }
  .sm-open {
    width: 100%;
    display: grid;
    grid-template-columns: 40px 18px minmax(0, 1fr);
    padding: 0;
    border: none;
    border-radius: 10px;
    background: none;
    font-family: inherit;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: background 0.15s;
  }
  .sm-open:hover {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  .sm-open:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }
  /* La réunion ouverte : un aplat, plus de cadre — le cadre ajoutait un trait
     de plus à une liste qui en avait déjà trop. */
  .sm-row-open .sm-open {
    background: var(--brand-soft-12);
  }
  .sm-row-open .sm-name {
    font-weight: 600;
  }

  /* QUAND : l'heure ou le jour, alignés à droite contre le fil. */
  .sm-when {
    padding-top: 8px;
    text-align: right;
    font-size: 11.5px;
    line-height: 16px;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* Le fil : un trait au-dessus du point, un trait dessous — deux segments
     plutôt qu'un trait masqué par le point, qui aurait demandé un cache à la
     couleur du fond (elle change au survol et à l'ouverture). Le point est
     centré sur la ligne du titre (6 px de marge + 20 px de ligne). */
  .sm-rail {
    position: relative;
    display: flex;
    justify-content: center;
    padding-top: 10px;
  }
  .sm-rail::before,
  .sm-rail::after {
    content: '';
    position: absolute;
    left: 50%;
    width: 1px;
    margin-left: -0.5px;
    background: var(--line-strong);
  }
  .sm-rail::before {
    top: 0;
    height: 7px;
  }
  .sm-rail::after {
    top: 25px;
    bottom: 0;
  }
  .sm-row-first .sm-rail::before,
  .sm-row-last .sm-rail::after {
    display: none;
  }
  .sm-rail :global(.tag-chip) {
    align-self: flex-start;
  }
  /* Sans tag : un anneau vide, pour que le fil ne saute pas une ligne. */
  .sm-notag {
    width: 10px;
    height: 10px;
    margin-top: 1px;
    box-sizing: border-box;
    border: 1.5px solid var(--ink-faint);
    border-radius: 50%;
  }

  .sm-body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 6px 6px 4px;
  }
  .sm-line {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  /* La place du bouton ⋯, seulement quand il est là : réservée en
     permanence, elle coupait un titre sur trois dans une colonne de 280 px. */
  .sm-row:hover .sm-head,
  .sm-row-open .sm-head,
  .sm-row:has(:focus-visible) .sm-head {
    padding-right: 24px;
  }
  .sm-name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13.5px;
    font-weight: 500;
    line-height: 20px;
  }
  /* Pas de titre : dit, en retrait — la marge porte déjà le jour ou l'heure. */
  .sm-name-none {
    font-style: italic;
    font-weight: 400;
    color: var(--ink-muted);
  }
  /* L'étincelle est en `position: absolute` (style.css, .tab-sparkle) : sa
     boîte à elle. */
  .sm-naming {
    position: relative;
    flex: none;
    width: 15px;
    height: 15px;
  }
  /* Toujours là, même vide : toutes les lignes ont la même hauteur, le fil
     garde son pas. */
  .sm-sub {
    min-height: 18px;
    font-size: 12px;
    line-height: 16px;
    color: var(--ink-muted);
  }
  .sm-meta {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sm-status {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  /* La seule pastille de la ligne : ce qui reste à faire. */
  .sm-state {
    padding: 0 8px;
    border-radius: 9px;
    background: var(--brand-soft-18);
    color: var(--brand-text-strong);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
  }
  .sm-row-open .sm-state {
    background: var(--surface);
  }
  .sm-live {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 500;
    color: var(--danger-text);
  }
  .sm-live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--alert-error);
  }
  .sm-writing {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-style: italic;
  }
  .sm-excerpt {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.4;
    color: var(--ink-soft);
  }
  .sm-excerpt-src {
    margin-right: 5px;
    font-size: 11px;
    color: var(--ink-muted);
  }
  .sm-excerpt mark {
    padding: 0 1px;
    border-radius: 3px;
    background: var(--brand-secondary-soft-18);
    color: inherit;
  }

  /* ⋯ : au bout de la ligne du titre, au survol ou au clavier. Au doigt,
     toujours là — le texte se resserre pour lui laisser la place. */
  .sm-more {
    position: absolute;
    top: 3px;
    right: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--ink-muted);
    cursor: pointer;
    opacity: 0;
  }
  .sm-row:hover .sm-more,
  .sm-row-open .sm-more,
  .sm-row:has(:focus-visible) .sm-more {
    opacity: 1;
  }
  .sm-more:hover {
    color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--line-strong);
  }
  .sm-more:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }
  @media (hover: none) {
    .sm-more {
      opacity: 1;
      top: 7px;
      right: 2px;
      width: 38px;
      height: 38px;
    }
    .sm-row:hover .sm-head,
    .sm-row-open .sm-head,
    .sm-row:has(:focus-visible) .sm-head {
      padding-right: 0;
    }
    .sm-body {
      padding-right: 42px;
    }
    .sm-open {
      grid-template-columns: 46px 20px minmax(0, 1fr);
    }
    .sm-field {
      height: 44px;
    }
  }

  .sm-rename {
    width: 100%;
    margin: 4px 0;
    padding: 6px 8px;
    border: 1px solid var(--brand);
    border-radius: 8px;
    font: inherit;
    font-size: 13.5px;
    outline: none;
    box-shadow: 0 0 0 3px var(--brand-soft-15);
  }

  .sm-empty {
    margin: 24px 6px;
    text-align: center;
    color: var(--ink-muted);
    font-size: 13px;
  }
  .sm-empty p {
    margin: 0 0 8px;
  }

  /* Le menu ⋯ : même habillage que celui de l'ancienne page. La classe
     `ctx-menu` est aussi celle que le retour arrière d'Android referme
     (utils/backNavigation.js). */
  .ctx-menu {
    position: fixed;
    z-index: 9999;
    min-width: 200px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 4px;
    box-shadow:
      0 10px 30px -8px rgb(var(--brand-rgb) / 0.25),
      0 4px 12px -2px rgba(0, 0, 0, 0.08);
    font-family: 'Lexend', sans-serif;
  }
  .ctx-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    background: none;
    border: none;
    border-radius: 7px;
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
    color: var(--ink);
    text-align: left;
  }
  .ctx-item:hover,
  .ctx-item:focus-visible {
    background: var(--surface-tint);
    color: var(--brand);
    outline: none;
  }
  .ctx-item-danger {
    color: var(--danger-text);
  }
  .ctx-item-danger:hover,
  .ctx-item-danger:focus-visible {
    background: var(--danger-bg);
    color: var(--danger-strong);
  }
  .ctx-label {
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ctx-item :global(.ctx-chevron) {
    margin-left: auto;
    color: var(--ink-faint);
  }
  .ctx-item-back {
    font-size: 12px;
    color: var(--ink-muted);
  }
  .ctx-item-back :global(.ctx-chevron-back) {
    transform: rotate(180deg);
  }
  .ctx-sep {
    height: 1px;
    background: var(--line);
    margin: 4px 0;
  }
  .ctx-delivery {
    --di-ring: #fff;
    max-width: 260px;
    padding: 8px 12px 6px;
    font-size: 12px;
    line-height: 1.45;
  }
</style>
