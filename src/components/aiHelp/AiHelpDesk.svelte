<script>
  /**
   * Le panneau de l'Aide IA — d'abord une CONVERSATION : le fil de ce qu'on
   * lui a demandé et de ce qu'elle a dit, qui s'empile vers le bas ; quelques
   * questions d'exemple ; un champ. On lui demande une synthèse, l'ordre du
   * jour, les actions, des idées — ou n'importe quoi sur la réunion en cours.
   *
   * À l'ordinateur il occupe la zone de droite de la réunion (`embedded`,
   * MeetingDrawer), ouverte par le bouton à son nom dans l'en-tête ; au
   * téléphone, la scène (AiHelpStage) l'ouvre en fenêtre.
   *
   * ── Ce qui l'entoure, en toutes lettres (décision du 2026-12-16) ─────────
   * Ses commandes étaient des icônes de 32 px sans nom, en double dans la
   * pastille du dock et dans son en-tête (cloche, curseurs, A−/A+), et le
   * plus gros bouton de la pastille l'éteignait sans le dire. Désormais :
   *   - l'en-tête dit qui elle est et ce qu'elle fait (« À l'écoute · dites
   *     « Alfred, … » », ou combien de fonctions sont coupées), avec UN
   *     interrupteur pour l'éteindre — visible depuis les trois onglets ;
   *   - trois onglets nommés : Conversation, Ordre du jour (AiHelpAgendaPanel,
   *     si le compte y a droit), Réglages (AiHelpSettings) ;
   *   - les exemples passent à la ligne : en rangée défilante, trois sur cinq
   *     étaient hors champ sans que rien ne le dise (840 px dans 364).
   *
   * Le fil montre TOUT ce qu'elle a dit — ses réponses comme ses interventions
   * spontanées — : c'est aussi l'endroit où relire une alerte rangée. Une
   * question posée ici reçoit sa réponse ici, et ne ressurgit pas sur la scène
   * quand on referme (`seen`).
   */
  import { afterUpdate, onDestroy, onMount } from 'svelte';
  import { uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';
  import {
    aiHelp,
    aiHelpOrb,
    aiHelpDeskView,
    aiHelpDomainOn,
    AI_HELP_DOMAINS,
    askAiHelp,
    closeAiHelpCards,
    setAiHelpEnabled,
  } from '../../stores/aiHelp.js';
  import AiOrb from './AiOrb.svelte';
  import AiIcon from './AiIcon.svelte';
  import AiHelpMessage from './AiHelpMessage.svelte';
  import AiHelpSwitch from './AiHelpSwitch.svelte';
  import AiHelpSettings from './AiHelpSettings.svelte';
  import AiHelpAgendaPanel from './AiHelpAgendaPanel.svelte';

  /** Dans la zone de la réunion (MeetingDrawer) : la zone fait le cadre, et
   *  « Fermer » devient « Replier » — replier n'écarte rien. */
  export let embedded = false;
  /** Replier la zone ; `null` : pas de bouton (la zone a le sien). */
  export let onFold = null;

  /** À cette distance du bas, on considère qu'on suit la conversation. */
  const NEAR_BOTTOM_PX = 48;

  let draft = '';
  let thread;
  let inner;
  let following = true;
  let observer = null;

  $: T = $uiText.aiHelp;
  $: name = $aiHelp.wakeWord || T.name;
  $: on = $aiHelp.enabled;
  // Questions-réponses coupées, le champ reste : on lui demande encore des
  // gestes. Les exemples, eux, sont des questions — ils s'effacent.
  $: answers = aiHelpDomainOn($aiHelp, 'qa');
  // L'ordre du jour n'a son onglet que si le compte peut le faire suivre.
  $: tabs = ['chat', ...($aiHelp.allowed.agenda ? ['agenda'] : []), 'settings'];
  $: view = tabs.includes($aiHelpDeskView) ? $aiHelpDeskView : 'chat';
  // Ce qu'elle fait, en une ligne : une fonction coupée se voit sans ouvrir les
  // réglages. Un domaine auquel le compte n'a pas droit n'est pas « coupé ».
  $: cut = AI_HELP_DOMAINS.filter(
    (key) => $aiHelp.allowed[key] && $aiHelp.domains[key] !== true,
  ).length;
  $: status = !on
    ? T.setupOff
    : cut === 1
      ? T.statusCutOne
      : cut > 1
        ? fill(T.statusCutMany, { count: cut })
        : fill(T.statusListening, { name });
  // Un rappel n'entre dans le fil qu'une fois sonné.
  $: messages = $aiHelp.items.filter(
    (item) => !(item.kind === 'reminder' && Date.parse(item.dueAt) > Date.now()),
  );
  $: waiting = $aiHelp.pending;
  $: errorText = $aiHelp.error ? fill(T.errors[$aiHelp.error] || T.errors.default, { name }) : '';

  // Fermer la conversation ferme TOUT : ce qui restait ouvert s'y lisait, rien
  // ne doit ressurgir en carte derrière elle.
  const close = () => closeAiHelpCards();

  function ask(question) {
    const text = String(question || '').trim();
    if (!text) return;
    draft = '';
    following = true;
    askAiHelp(text, { seen: true });
  }

  function toBottom() {
    if (thread && following) thread.scrollTop = thread.scrollHeight;
  }
  function onScroll() {
    following = thread.scrollHeight - thread.scrollTop - thread.clientHeight <= NEAR_BOTTOM_PX;
  }

  // Un message de plus, une question en attente, le retour des réglages : la
  // conversation reste collée à son dernier message — sauf si on est remonté lire.
  afterUpdate(toBottom);

  // Une réponse s'écrit mot à mot : elle grandit APRÈS son arrivée. On suit la
  // hauteur du fil, pas seulement sa longueur.
  onMount(() => {
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(toBottom);
  });
  $: if (observer && inner) {
    observer.disconnect();
    observer.observe(inner);
  }
  onDestroy(() => observer?.disconnect());
</script>

<section class="aidk" class:aidk-embedded={embedded} aria-label={fill(T.askTitle, { name })}>
  <header class="aidk-head">
    <AiOrb state={$aiHelpOrb} size={36} />
    <span class="aidk-id">
      <span class="aidk-title">{name}</span>
      <span class="aidk-status">{status}</span>
    </span>
    <AiHelpSwitch checked={on} label={T.setupSwitch} onChange={setAiHelpEnabled} />
    {#if !embedded}
      <button type="button" class="aidk-icon-btn" aria-label={T.close} on:click={close}>
        <AiIcon name="close" size={17} strokeWidth={2} />
      </button>
    {:else if onFold}
      <button
        type="button"
        class="aidk-icon-btn"
        aria-label={T.fold}
        title={T.fold}
        on:click={onFold}
      >
        <AiIcon name="fold" size={19} strokeWidth={2} />
      </button>
    {/if}
  </header>

  {#if !on}
    <!-- Éteinte : le panneau le dit, et un geste suffit à la rallumer. -->
    <div class="aidk-off">
      <p class="aidk-off-title">{T.offTitle}</p>
      <p class="aidk-muted">{T.offBody}</p>
      <button type="button" class="aidk-chip" on:click={() => setAiHelpEnabled(true)}>
        {T.turnOn}
      </button>
    </div>
  {:else}
    <div class="aidk-tabs" role="tablist" aria-label={name}>
      {#each tabs as key (key)}
        <button
          type="button"
          role="tab"
          class="aidk-tab"
          aria-selected={view === key}
          on:click={() => aiHelpDeskView.set(key)}
        >
          {T.tabs[key]}
        </button>
      {/each}
    </div>

    {#if view === 'settings'}
      <AiHelpSettings />
    {:else if view === 'agenda'}
      <AiHelpAgendaPanel />
    {:else}
      <div
        class="aidk-thread"
        bind:this={thread}
        on:scroll={onScroll}
        role="log"
        aria-live="polite"
      >
        <div class="aidk-thread-inner" bind:this={inner}>
          {#if messages.length === 0 && waiting.length === 0}
            <p class="aidk-empty">
              {fill(answers ? T.chatEmpty : T.chatEmptyCommands, { name })}
            </p>
          {/if}
          {#each messages as item (item.id)}
            <AiHelpMessage {item} {name} myBrainUrl={$aiHelp.myBrainUrl} />
          {/each}
          {#each waiting as wait (wait.key)}
            <AiHelpMessage
              thinking
              {name}
              item={{ kind: 'answer' }}
              question={wait.question}
              voice={wait.voice}
            />
          {/each}
          {#if errorText}<p class="aidk-error" role="alert">{errorText}</p>{/if}
        </div>
      </div>

      {#if answers}
        <div class="aidk-suggestions">
          {#each T.suggestions as suggestion (suggestion)}
            <button type="button" class="aidk-chip" on:click={() => ask(suggestion)}>
              {suggestion}
            </button>
          {/each}
        </div>
      {:else}
        <p class="aidk-muted">{fill(T.commandsOnly, { name })}</p>
      {/if}
      <form class="aidk-form" on:submit|preventDefault={() => ask(draft)}>
        <label for="aidk-ask" class="aidk-sr">
          {fill(answers ? T.askLabel : T.askLabelCommands, { name })}
        </label>
        <input
          id="aidk-ask"
          type="text"
          autocomplete="off"
          maxlength="400"
          placeholder={answers ? T.askPlaceholder : T.askPlaceholderCommands}
          bind:value={draft}
        />
        <button type="submit" class="aidk-send" aria-label={T.askSend} disabled={!draft.trim()}>
          <AiIcon name="send" size={17} strokeWidth={2.2} />
        </button>
      </form>
    {/if}
  {/if}
</section>

<style>
  .aidk {
    display: flex;
    flex-direction: column;
    gap: 10px;
    /* La hauteur suit le cran de taille (--ai-scale, posé par la scène). */
    height: min(calc(52vh + 12vh * var(--ai-scale, 1)), calc(540px * var(--ai-scale, 1)));
    box-sizing: border-box;
    padding: 12px 14px 14px;
    border: 1.5px solid var(--ai-line);
    border-radius: 20px;
    background: var(--surface);
    box-shadow: 0 24px 60px -18px var(--ai-glow);
    font-family: 'Lexend', sans-serif;
    text-align: left;
  }
  /* Dans la zone de la réunion : elle fait le cadre, le panneau en prend la hauteur. */
  .aidk.aidk-embedded {
    height: 100%;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .aidk-head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  /* Son nom, et dessous ce qu'elle fait : la ligne d'état remplace le mot
     d'appel qui s'écrivait dans la pastille du dock. */
  .aidk-id {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .aidk-title {
    font-size: calc(15.5px * var(--ai-scale, 1));
    font-weight: 600;
    line-height: 1.2;
    color: var(--ai-ink);
  }
  .aidk-status {
    font-size: calc(12px * var(--ai-scale, 1));
    line-height: 1.3;
    /* Étroit, elle tient en deux lignes égales plutôt qu'en une et trois signes. */
    text-wrap: balance;
    color: var(--mb-text-secondary);
  }
  /* Trois onglets nommés : celui qu'on regarde est en relief. */
  .aidk-tabs {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 14px;
    background: var(--ai-soft);
  }
  /* Largeur selon le nom, le reste partagé : « Conversation » ne tenait pas
     dans un tiers de la zone à 1 024 px. Agrandis, ils passent à la ligne. */
  .aidk-tab {
    flex: 1 1 auto;
    min-height: 38px;
    padding: 0 4px;
    white-space: nowrap;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: var(--mb-text-secondary);
    font-family: inherit;
    font-size: calc(12.5px * var(--ai-scale, 1));
    font-weight: 500;
    cursor: pointer;
    transition:
      background 0.15s,
      color 0.15s;
  }
  .aidk-tab:hover {
    color: var(--ai-ink);
  }
  .aidk-tab[aria-selected='true'] {
    background: var(--surface);
    color: var(--ai-ink);
    font-weight: 600;
    box-shadow: 0 1px 3px rgb(var(--ai-rgb) / 0.22);
  }
  .aidk-icon-btn {
    width: 40px;
    height: 40px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--mb-text-secondary);
    cursor: pointer;
    transition: background 0.15s;
  }
  .aidk-icon-btn:hover {
    background: var(--ai-soft);
  }

  /* Le fil : c'est lui qui prend la place, et lui seul qui défile. */
  .aidk-thread {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin: 0 -4px;
    padding: 2px 4px;
  }
  .aidk-thread-inner {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 100%;
    /* Peu de messages : ils se posent en bas, près du champ, comme dans toute
       messagerie — puis s'empilent et font défiler. */
    justify-content: flex-end;
  }
  .aidk-empty {
    margin: auto 0;
    padding: 0 8px;
    font-size: calc(13px * var(--ai-scale, 1));
    line-height: 1.6;
    text-align: center;
    color: var(--mb-text-secondary);
  }
  /* Les bulles du fil : AiHelpMessage, partagé avec l'onglet de relecture. */
  .aidk-muted {
    margin: 0;
    font-size: calc(12px * var(--ai-scale, 1));
    line-height: 1.5;
    color: var(--mb-text-secondary);
  }
  .aidk-error {
    margin: 0;
    padding: 7px 10px;
    border: 1px solid var(--danger-line);
    border-radius: 10px;
    background: var(--danger-bg);
    font-size: calc(12.5px * var(--ai-scale, 1));
    color: var(--danger-text);
  }
  .aidk-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .aidk-off {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 0 12px;
    text-align: center;
  }
  .aidk-off-title {
    margin: 0;
    font-size: calc(14.5px * var(--ai-scale, 1));
    font-weight: 600;
    color: var(--ink);
  }

  /* Les exemples : ils passent à la ligne, tous visibles. En une rangée
     défilante, trois sur cinq restaient hors champ sans que rien ne le dise. */
  .aidk-suggestions {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .aidk-chip {
    flex: none;
    min-height: 34px;
    padding: 0 12px;
    border: 1.5px solid var(--ai-line);
    border-radius: 15px;
    background: var(--surface);
    color: var(--ai-ink);
    font-family: inherit;
    font-size: calc(12px * var(--ai-scale, 1));
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background 0.15s,
      transform 0.15s;
  }
  .aidk-chip:hover {
    background: var(--ai-soft);
  }
  .aidk-chip:active {
    transform: scale(0.96);
  }
  .aidk-form {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
  }
  .aidk-form input {
    flex: 1;
    min-width: 0;
    height: 42px;
    padding: 0 16px;
    border: 1.5px solid var(--ai-line);
    border-radius: 21px;
    background: var(--surface);
    font-family: inherit;
    font-size: calc(13.5px * var(--ai-scale, 1));
    color: var(--ink);
  }
  .aidk-send {
    width: 42px;
    height: 42px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 50%;
    background: var(--ai);
    color: #fff;
    cursor: pointer;
    transition:
      transform 0.15s,
      opacity 0.15s;
  }
  .aidk-send:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .aidk-send:not(:disabled):active {
    transform: scale(0.94);
  }
  .aidk button:focus-visible,
  .aidk input:focus-visible {
    outline: 2px solid var(--ai);
    outline-offset: 2px;
  }

  /* Téléphone : le clavier prend la moitié de l'écran — le pupitre s'en tient
     à ce qu'il reste. */
  @media (max-width: 768px) {
    .aidk {
      height: min(calc(48vh + 12vh * var(--ai-scale, 1)), calc(520px * var(--ai-scale, 1)));
    }
    /* Les exemples à la ligne prennent de la hauteur au fil : plus serrés, ils
       tiennent à deux par rangée. */
    .aidk-suggestions .aidk-chip {
      padding: 0 10px;
      font-size: calc(11.5px * var(--ai-scale, 1));
    }
    .aidk-empty {
      font-size: calc(12.5px * var(--ai-scale, 1));
      line-height: 1.5;
    }
  }
  @media (pointer: coarse) {
    .aidk-icon-btn,
    .aidk-send {
      width: 44px;
      height: 44px;
    }
    .aidk-tab {
      min-height: 44px;
    }
    .aidk-chip {
      min-height: 40px;
    }
    .aidk-form input {
      height: 46px;
      /* 16 px : en dessous, Safari iOS zoome sur le champ à la saisie. */
      font-size: calc(16px * var(--ai-scale, 1));
    }
  }
</style>
