<script>
  /**
   * Repli « Réglages avancés » — le technique d'un écran de réglages, rangé
   * sous l'essentiel : un rythme d'analyse, un banc d'essai, un moteur de voix.
   * Ce sont des réglages qu'on touche une fois, ou jamais ; à plat, ils
   * noyaient ceux qu'on vient chercher (retour d'usage du 2026-12-15).
   *
   * Un `<details>` natif, et non un bloc `{#if}` : son contenu RESTE dans le
   * document quand il est fermé. C'est ce qui permet à la recherche des
   * réglages de retrouver un titre replié et de l'ouvrir
   * (utils/revealSetting.js), et à un formulaire de garder ses champs montés —
   * un `bind:value` dans un bloc détruit perdrait sa saisie au repli.
   *
   * `detail` dit ce qu'il y a dedans (« rythme, banc d'essai, consigne ») :
   * sans lui, il faudrait ouvrir pour savoir si ce qu'on cherche s'y trouve.
   */
  import IconChevron from '~icons/solar/alt-arrow-down-linear';

  /** Libellé du repli — « Réglages avancés ». */
  export let label = '';
  /** Ce qu'il contient, en quelques mots. */
  export let detail = '';
  export let open = false;
</script>

<details class="af" bind:open>
  <summary class="af-summary">
    <span class="af-chevron" aria-hidden="true"><IconChevron width="16" height="16" /></span>
    <span class="af-label">{label}</span>
    {#if detail}<span class="af-detail">{detail}</span>{/if}
  </summary>
  <div class="af-body"><slot /></div>
</details>

<style>
  .af {
    border: 1px dashed var(--line-faint);
    border-radius: 10px;
    background: var(--surface);
  }
  .af-summary {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem 0.6rem;
    min-height: 44px;
    padding: 0.35rem 1.1rem;
    box-sizing: border-box;
    cursor: pointer;
    list-style: none;
    border-radius: 10px;
    font-size: 0.9rem;
    color: var(--ink-soft);
  }
  .af-summary::-webkit-details-marker {
    display: none;
  }
  .af-summary:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  @media (hover: hover) {
    .af-summary:hover {
      background: var(--surface-tint);
    }
  }
  .af-chevron {
    display: inline-flex;
    color: var(--brand-text);
    transition: transform 0.15s;
  }
  .af[open] > .af-summary .af-chevron {
    transform: rotate(180deg);
  }
  .af-label {
    font-weight: 600;
  }
  .af-detail {
    font-size: 0.82rem;
    color: var(--ink-muted);
  }
  .af-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 0.4rem 1.1rem 1.1rem;
  }
  @media (prefers-reduced-motion: reduce) {
    .af-chevron {
      transition: none;
    }
  }
</style>
