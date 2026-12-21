<script>
  /**
   * Éditer un tag de n'importe où — l'hôte unique, monté une fois par
   * App.svelte : la FICHE du tag en panneau latéral et le MENU du clic droit
   * (TagMenu), tous deux pilotés par stores/tagQuickEdit.js.
   *
   * ── La fiche en panneau ──────────────────────────────────────────────────
   * C'est la fiche de « Mes tags », pas une copie : TagsPanel monté en mode
   * « un seul tag » (`soloId`). Même nom sur place, mêmes pastilles, même
   * « Que doit savoir l'IA ? » enregistré à la pause, mêmes règles de
   * rangement et d'envoi, même suppression confirmée — et donc rien à tenir
   * en double quand la fiche évolue.
   *
   * Le panneau n'est PAS modal : on corrige le contexte d'un tag en relisant
   * le compte rendu ou la transcription juste à côté. Sur un écran large il
   * occupe le bord droit ; sur un téléphone, tout l'écran (avec « Fermer » en
   * tête). Il se ferme par sa croix, Échap, la suppression du tag, ou
   * l'ouverture de « Réglages » — où la même fiche est déjà, en grand.
   *
   * Le focus va au panneau à l'ouverture (ou au champ demandé, cf.
   * TagFiche `startWith`) et revient à l'élément d'origine à la fermeture :
   * au clavier, on retrouve sa place dans l'historique ou l'en-tête.
   */
  import { tick } from 'svelte';
  import { fly } from 'svelte/transition';
  import { uiText } from '../store.js';
  import { tagsById } from '../stores/tags.js';
  import { activePanel, openPanel } from '../stores/panels.js';
  import { tagFiche, tagMenu, closeTagFiche } from '../stores/tagQuickEdit.js';
  import TagMenu from './TagMenu.svelte';
  import TagsPanel from './TagsPanel.svelte';
  import IconClose from '~icons/solar/close-circle-linear';

  $: q = $uiText.tagQuick;
  $: ficheTag = $tagFiche ? $tagsById.get($tagFiche.tagId) || null : null;

  // Le tag n'est plus au catalogue (supprimé depuis la fiche elle-même, ou
  // ailleurs) : il n'y a plus de fiche à montrer.
  $: if ($tagFiche && !ficheTag) closeTagFiche();
  // « Réglages » s'ouvre par-dessus l'écran de la réunion : la fiche y est.
  $: if ($tagFiche && $activePanel) closeTagFiche();

  let drawerEl;
  /** Où rendre le focus à la fermeture. */
  let returnFocus = null;
  let shownSeq = null;

  $: onFicheChange($tagFiche);

  async function onFicheChange(state) {
    const seq = state ? state.seq : null;
    if (seq === shownSeq) return;
    shownSeq = seq;
    if (!state) {
      const back = returnFocus;
      returnFocus = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
      return;
    }
    if (!returnFocus && !drawerEl?.contains(document.activeElement)) {
      returnFocus = document.activeElement;
    }
    await tick();
    // Un champ demandé (contexte, nom) prend le focus lui-même (TagFiche).
    if (!state.focus) drawerEl?.focus({ preventScroll: true });
  }

  /**
   * Échap ferme le panneau — sauf s'il vient d'une fenêtre ouverte DANS la
   * fiche (pastilles, dossier, destinataires, suppression) ou d'un champ
   * qui l'a déjà consommé (le nom en saisie annule sa saisie).
   */
  function onKey(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // Non modal : Échap ne vaut que dans le panneau, pas pendant qu'on lit
    // ou édite la réunion à côté.
    if (!drawerEl?.contains(event.target)) return;
    const inner = event.target?.closest?.('[role="dialog"], [role="alertdialog"]');
    if (inner && inner !== drawerEl) return;
    event.preventDefault();
    closeTagFiche();
  }

  function openAllTags() {
    closeTagFiche();
    openPanel('config', 'tags');
  }
</script>

<svelte:window on:keydown={onKey} />

{#if $tagFiche && ficheTag}
  <aside
    class="tqe"
    bind:this={drawerEl}
    role="dialog"
    aria-modal="false"
    aria-label={q.ficheTitle}
    tabindex="-1"
    transition:fly={{ x: 48, duration: 180 }}
  >
    <div class="tqe-bar">
      <span class="tqe-title">{q.ficheTitle}</span>
      <button type="button" class="tqe-link" on:click={openAllTags}>{q.allTags}</button>
      <button
        type="button"
        class="tqe-close"
        aria-label={q.close}
        title={q.close}
        on:click={closeTagFiche}
      >
        <IconClose width="20" height="20" aria-hidden="true" />
      </button>
    </div>
    <div class="tqe-body">
      <TagsPanel
        soloId={ficheTag.id}
        soloFocus={$tagFiche.focus}
        soloSeq={$tagFiche.seq}
        onClose={closeTagFiche}
      />
    </div>
  </aside>
{/if}

{#if $tagMenu}
  <TagMenu menu={$tagMenu} />
{/if}

<style>
  /* Au-dessus de la barre d'app et du tiroir de la sidebar sur téléphone
     (8500-8700 : on ouvre la fiche depuis une pastille du tiroir), sous les
     menus (9999+) et les fenêtres de la fiche (suppression 10000, dossier et
     destinataires 10055). */
  .tqe {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 8800;
    display: flex;
    flex-direction: column;
    width: min(460px, 100vw);
    box-sizing: border-box;
    background: var(--surface-tint);
    border-left: 1px solid var(--line-strong);
    box-shadow: -28px 0 56px -36px color-mix(in srgb, var(--ink) 45%, transparent);
    outline: none;
  }
  .tqe-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    padding: calc(10px + var(--safe-top, 0px)) 10px 10px 18px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  .tqe-title {
    flex: 1;
    min-width: 0;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--ink-muted);
  }
  .tqe-link {
    padding: 6px 8px;
    border: none;
    border-radius: 8px;
    background: none;
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--brand-text);
    cursor: pointer;
  }
  .tqe-link:hover {
    background: var(--brand-secondary-soft-08);
  }
  .tqe-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 10px;
    background: none;
    color: var(--ink-muted);
    cursor: pointer;
  }
  .tqe-close:hover {
    background: var(--brand-secondary-soft-08);
    color: var(--ink);
  }
  .tqe-link:focus-visible,
  .tqe-close:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }
  /* La fiche défile dans .tgp-body (TagsPanel) : une colonne flex bornée. */
  .tqe-body {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  @media (pointer: coarse) {
    .tqe-close {
      width: 44px;
      height: 44px;
    }
  }
</style>
