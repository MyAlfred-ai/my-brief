<script>
  /**
   * L'onglet « Réglages » du panneau d'Alfred, pour la réunion en cours : ce
   * qu'on règle rarement, en lignes entières et nommées — ce qu'il fait
   * (domaines), le projet de la réunion, ses sons et sa voix, la taille de
   * son texte. Ce qui vaut pour TOUTES les réunions — démarrage, sons, voix —
   * s'ouvre d'ici, dans Réglages → Aide IA.
   *
   * L'interrupteur général n'y est pas : il est dans l'en-tête du panneau
   * (AiHelpDesk), visible depuis les trois onglets. Et l'ordre du jour a le
   * sien (AiHelpAgendaPanel) : on le consulte pendant la réunion, ce n'est pas
   * un réglage.
   *
   * Avant le 2026-12-16, ces réglages étaient des icônes sans nom réparties
   * entre la pastille du dock et l'en-tête du pupitre (cloche, curseurs,
   * A−/A+) : « pas faciles à sélectionner », et en double.
   */
  import { tick } from 'svelte';
  import { uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';
  import {
    aiHelp,
    aiHelpSize,
    AI_HELP_SIZE_MAX,
    setAiHelpSize,
    chooseAiHelpProject,
    declineAiHelpProject,
    searchAiHelpProjects,
  } from '../../stores/aiHelp.js';
  import AiIcon from './AiIcon.svelte';
  import AiHelpDomains from './AiHelpDomains.svelte';
  import AiHelpSoundButton from './AiHelpSoundButton.svelte';
  import { openPanel } from '../../stores/panels.js';

  const SEARCH_DEBOUNCE_MS = 300;

  let picking = false;
  let query = '';
  let results = [];
  let searched = false;
  let searchTimer = null;

  $: T = $uiText.aiHelp;
  $: name = $aiHelp.wakeWord || T.name;
  $: on = $aiHelp.enabled;
  $: size = Math.min(AI_HELP_SIZE_MAX, Math.max(0, $aiHelpSize));
  $: withProject = on && $aiHelp.myBrain && ($aiHelp.domains.project || $aiHelp.domains.qa);
  $: projectText = $aiHelp.project
    ? fill(T.projectLinked, { project: $aiHelp.project.title || $aiHelp.project.path })
    : $aiHelp.projectDeclined
      ? T.projectNone
      : T.projectUnknown;

  function onQuery(value) {
    query = value;
    clearTimeout(searchTimer);
    if (value.trim().length < 2) {
      results = [];
      searched = false;
      return;
    }
    searchTimer = setTimeout(async () => {
      const asked = value;
      const res = await searchAiHelpProjects(asked);
      if (asked !== query) return;
      results = res.ok ? res.projects : [];
      searched = true;
    }, SEARCH_DEBOUNCE_MS);
  }

  async function startPicking() {
    picking = true;
    await tick();
    document.getElementById('aidk-project')?.focus();
  }

  function pick(path) {
    picking = false;
    query = '';
    results = [];
    searched = false;
    if (path) chooseAiHelpProject(path);
    else declineAiHelpProject();
  }
</script>

<div class="aist">
  <span class="aidk-label">{T.domainsLabel}</span>
  <AiHelpDomains variant="menu" />

  {#if withProject}
    <div class="aidk-field aidk-project">
      <span class="aidk-project-line">
        <AiIcon name="book" size={15} />
        <span class="aidk-project-text" class:aidk-project-unknown={!$aiHelp.project}>
          {projectText}
        </span>
        {#if !picking}
          <button type="button" class="aidk-link" on:click={startPicking}>
            {T.projectChange}
          </button>
        {/if}
      </span>
      {#if picking}
        <label for="aidk-project" class="aidk-sr">{T.projectSearch}</label>
        <div class="aidk-search">
          <AiIcon name="search" size={16} />
          <input
            id="aidk-project"
            type="text"
            autocomplete="off"
            placeholder={T.projectSearch}
            value={query}
            on:input={(e) => onQuery(e.currentTarget.value)}
          />
        </div>
        {#each results as project (project.path)}
          <button type="button" class="aidk-row" on:click={() => pick(project.path)}>
            {project.title}
          </button>
        {/each}
        {#if searched && results.length === 0}
          <p class="aidk-muted">{T.projectEmpty}</p>
        {/if}
        <button type="button" class="aidk-link" on:click={() => pick('')}>
          {T.projectNone}
        </button>
      {/if}
    </div>
  {/if}

  {#if !$aiHelp.myBrain}
    <!-- La raison, pas un constat : « votre groupe », « la clé », « pas relié »
           ne se règlent pas au même endroit. -->
    <p class="aidk-muted aidk-reason">
      {fill(T.noBrainReasons[$aiHelp.myBrainReason] || T.noBrain, { name })}
    </p>
  {/if}

  <span class="aidk-label aist-section">{T.soundSection}</span>
  <AiHelpSoundButton />

  <span class="aidk-label aist-section" id="aist-size">{T.sizeLabel}</span>
  <div class="aist-sizes" role="radiogroup" aria-labelledby="aist-size">
    {#each T.sizes as sizeName, index (sizeName)}
      <button
        type="button"
        class="aist-size"
        class:aist-size-on={size === index}
        role="radio"
        aria-checked={size === index}
        on:click={() => setAiHelpSize(index)}
      >
        <span class="aist-size-a aist-size-a{index}" aria-hidden="true">A</span>
        {sizeName}
      </button>
    {/each}
  </div>

  <!-- Pour TOUTES les réunions : démarrage, sons, voix — l'onglet « Aide IA »
       de « Pendant la réunion », puisqu'on vient d'une réunion. -->
  <button type="button" class="aidk-link aist-prefs" on:click={() => openPanel('config', 'aiHelp')}>
    {T.openPreferences}
  </button>
</div>

<style>
  .aist {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    font-family: 'Lexend', sans-serif;
  }
  .aist-prefs {
    align-self: flex-start;
    margin-top: 2px;
  }
  .aidk-muted {
    margin: 0;
    font-size: calc(12px * var(--ai-scale, 1));
    line-height: 1.5;
    color: var(--mb-text-secondary);
  }
  .aist-section {
    margin-top: 6px;
  }
  /* La taille du texte : trois choix nommés, le « A » à l'échelle de ce qu'il
     donne — on voit ce qu'on choisit avant de cliquer. */
  .aist-sizes {
    display: flex;
    gap: 8px;
  }
  .aist-size {
    flex: 1;
    min-width: 0;
    min-height: 52px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    background: var(--surface);
    color: var(--mb-text-secondary);
    font-family: inherit;
    font-size: 11.5px;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .aist-size:hover {
    border-color: var(--ai-line);
  }
  .aist-size-on {
    border: 2px solid var(--ai);
    background: var(--ai-soft);
    color: var(--ai-ink);
    font-weight: 600;
  }
  .aist-size-a {
    font-weight: 600;
    line-height: 1;
  }
  .aist-size-a0 {
    font-size: 13px;
  }
  .aist-size-a1 {
    font-size: 16px;
  }
  .aist-size-a2 {
    font-size: 19px;
  }
  .aidk-label {
    font-size: calc(12px * var(--ai-scale, 1));
    font-weight: 600;
    color: var(--mb-text-secondary);
  }
  .aidk-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .aidk-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-top: 10px;
    border-top: 1px solid var(--ai-soft-strong);
  }
  .aidk-reason {
    padding-top: 10px;
    border-top: 1px solid var(--ai-soft-strong);
  }
  .aist input {
    font-family: inherit;
    color: var(--ink);
  }
  .aidk-project-line {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--ai-ink);
    font-size: calc(13px * var(--ai-scale, 1));
  }
  .aidk-project-text {
    flex: 1;
    min-width: 0;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .aidk-project-unknown {
    font-weight: 400;
    color: var(--mb-text-secondary);
  }
  .aidk-link {
    align-self: flex-start;
    min-height: 30px;
    padding: 0 4px;
    border: none;
    background: transparent;
    color: var(--ai-ink);
    font-family: inherit;
    font-size: calc(12.5px * var(--ai-scale, 1));
    font-weight: 500;
    text-decoration: underline;
    cursor: pointer;
  }
  .aidk-search {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 38px;
    padding: 0 12px;
    border: 1.5px solid var(--ai-line);
    border-radius: 19px;
    color: var(--mb-text-secondary);
  }
  .aidk-search input {
    flex: 1;
    min-width: 0;
    height: 30px;
    border: none;
    outline: none;
    background: transparent;
    font-size: calc(13px * var(--ai-scale, 1));
  }
  .aidk-search:focus-within {
    outline: 2px solid var(--ai);
    outline-offset: 1px;
  }
  .aidk-row {
    display: flex;
    align-items: center;
    width: 100%;
    box-sizing: border-box;
    min-height: 36px;
    padding: 5px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    font-family: inherit;
    font-size: calc(13px * var(--ai-scale, 1));
    text-align: left;
    cursor: pointer;
    transition: background 0.15s;
  }
  .aidk-row:hover {
    background: var(--ai-soft);
  }
  .aist button:focus-visible,
  .aist input:focus-visible {
    outline: 2px solid var(--ai);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    .aidk-row,
    .aidk-link {
      min-height: 44px;
    }
    .aidk-search input {
      /* 16 px : en dessous, Safari iOS zoome sur le champ à la saisie. */
      font-size: calc(16px * var(--ai-scale, 1));
    }
  }
</style>
