<script>
  /**
   * Bas de la page « Infographies » : deux réglages faits AILLEURS, rappelés là
   * où on les cherche — le logo que portent les infographies (page
   * « Identité ») et qui a le droit d'en générer (page « Groupes »). Avant,
   * il fallait savoir que l'infographie dépendait de trois écrans.
   *
   * Composant de présentation : l'état du logo vient du diagnostic
   * d'organisation (stores/configChecks.js, code `company_logo_missing`), déjà
   * chargé pour les pastilles de la colonne — aucun appel ici.
   */
  import IconBuildings from '~icons/solar/buildings-2-linear';
  import IconArrow from '~icons/solar/arrow-right-linear';
  import DashCard from '../ui/DashCard.svelte';
  import { selectPanelSection } from '../../stores/panels.js';
  import { uiText } from '../../store.js';

  /** Constats du diagnostic d'organisation : `[{section, code, level}]`. */
  export let issues = [];

  $: texts = $uiText.adminInfographicRefs;
  $: logoMissing = (issues || []).some((issue) => issue.code === 'company_logo_missing');
</script>

<DashCard id="ir-refs" icon={IconBuildings} title={texts.title} info={texts.intro}>
  <ul class="ir-rows">
    <li class="ir-row">
      <span class="ir-text">
        <span class="ir-label">{texts.logoLabel}</span>
        <span class="ir-hint">{logoMissing ? texts.logoMissing : texts.logoSet}</span>
      </span>
      {#if logoMissing}<span class="ir-flag">{texts.logoFlag}</span>{/if}
      <button type="button" class="ir-link" on:click={() => selectPanelSection('branding')}>
        {texts.logoLink}
        <IconArrow width="14" height="14" aria-hidden="true" />
      </button>
    </li>
    <li class="ir-row">
      <span class="ir-text">
        <span class="ir-label">{texts.groupsLabel}</span>
        <span class="ir-hint">{texts.groupsHint}</span>
      </span>
      <button type="button" class="ir-link" on:click={() => selectPanelSection('groups')}>
        {texts.groupsLink}
        <IconArrow width="14" height="14" aria-hidden="true" />
      </button>
    </li>
  </ul>
</DashCard>

<style>
  .ir-rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .ir-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .ir-text {
    flex: 1 1 220px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ir-label {
    font-size: 13.5px;
    font-weight: 500;
    color: var(--ink);
  }
  .ir-hint {
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--ink-muted);
  }
  .ir-flag {
    flex: none;
    padding: 2px 9px;
    border-radius: 10px;
    background: var(--warn-bg);
    color: var(--warn-text);
    font-size: 11.5px;
    font-weight: 600;
  }
  .ir-link {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    color: var(--brand-text);
    cursor: pointer;
  }
  .ir-link:hover {
    text-decoration: underline;
  }
  .ir-link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .ir-link {
      min-height: 44px;
    }
  }
</style>
