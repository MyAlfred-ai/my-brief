<script>
  /**
   * L'onglet « Ordre du jour » du panneau d'Alfred : l'ordre du jour tel
   * qu'il le suit — ce qu'on a ajouté, ce qu'il a entendu —, l'état de chaque
   * point, et un champ pour en ajouter. Un point mal compris se retire d'un
   * clic.
   *
   * Il vivait dans les réglages du pupitre, derrière une icône (2026-11-12).
   * Or on le consulte PENDANT la réunion — où en est-on, que reste-t-il — : ce
   * n'est pas un réglage, il a son onglet, à côté de la conversation
   * (2026-12-16).
   *
   * Suivi coupé (domaine `agenda` éteint dans Réglages) : l'onglet le dit et
   * dit où le rallumer, plutôt que de montrer une liste qu'Alfred ne tient plus.
   */
  import { uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';
  import {
    aiHelp,
    aiHelpDomainOn,
    addAiHelpAgendaPoint,
    removeAiHelpAgendaPoint,
  } from '../../stores/aiHelp.js';
  import AiIcon from './AiIcon.svelte';
  import AiHelpAgenda from './AiHelpAgenda.svelte';

  let point = '';

  $: T = $uiText.aiHelp;
  $: name = $aiHelp.wakeWord || T.name;
  $: tracked = aiHelpDomainOn($aiHelp, 'agenda');
  $: agenda = $aiHelp.agendaState;

  function addPoint() {
    if (!point.trim()) return;
    addAiHelpAgendaPoint(point);
    point = '';
  }
</script>

<div class="aiag">
  {#if !tracked}
    <p class="aiag-muted">{T.agendaOff}</p>
  {:else}
    {#if agenda.length}
      <AiHelpAgenda points={agenda} onRemove={removeAiHelpAgendaPoint} />
    {:else}
      <p class="aiag-muted">{fill(T.agendaEmpty, { name })}</p>
    {/if}
    <form class="aiag-form" on:submit|preventDefault={addPoint}>
      <label for="aidk-agenda" class="aiag-sr">{T.agendaAddLabel}</label>
      <input
        id="aidk-agenda"
        type="text"
        autocomplete="off"
        maxlength="160"
        placeholder={T.agendaAddPlaceholder}
        bind:value={point}
      />
      <button type="submit" class="aiag-add" aria-label={T.agendaAdd} title={T.agendaAdd}>
        <AiIcon name="plus" size={18} strokeWidth={2.2} />
      </button>
    </form>
  {/if}
</div>

<style>
  .aiag {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-family: 'Lexend', sans-serif;
  }
  .aiag-muted {
    margin: 0;
    font-size: calc(12.5px * var(--ai-scale, 1));
    line-height: 1.5;
    color: var(--mb-text-secondary);
  }
  .aiag-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .aiag-form {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
  }
  .aiag-form input {
    flex: 1;
    min-width: 0;
    height: 44px;
    box-sizing: border-box;
    padding: 0 14px;
    border: 1.5px solid var(--ai-line);
    border-radius: 22px;
    background: var(--surface);
    font-family: inherit;
    font-size: calc(13.5px * var(--ai-scale, 1));
    color: var(--ink);
  }
  .aiag-add {
    width: 44px;
    height: 44px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1.5px solid var(--ai-line);
    border-radius: 50%;
    background: var(--ai-soft);
    color: var(--ai-ink);
    cursor: pointer;
    transition: background 0.15s;
  }
  .aiag-add:hover {
    background: var(--ai-soft-strong);
  }
  .aiag button:focus-visible,
  .aiag input:focus-visible {
    outline: 2px solid var(--ai);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .aiag-form input {
      /* 16 px : en dessous, Safari iOS zoome sur le champ à la saisie. */
      font-size: calc(16px * var(--ai-scale, 1));
    }
  }
</style>
