<script>
  /**
   * « Essayer à la voix » — sous le choix du modèle de transcription
   * (Administration → Pendant la réunion → Transcription). L'administrateur
   * parle quelques secondes et lit ce que le modèle écrit : le test d'accès
   * dit qu'un modèle répond, pas qu'il entend bien.
   *
   * L'essai porte sur le modèle SÉLECTIONNÉ, enregistré ou non, avec la clé
   * collée si elle ne l'est pas encore — le même ordre que le test d'accès :
   * choisir, écouter, enregistrer.
   *
   * Composant d'écran : la mécanique (micro, session, socket) est celle de
   * lib/realtime/voiceTest.js, la même pile que le direct d'une réunion. Ce
   * qui n'est pas encore mis au propre s'affiche en clair-obscur, comme en
   * réunion : on voit le modèle se reprendre.
   */
  import { onDestroy, tick } from 'svelte';
  import IconMic from '~icons/solar/microphone-3-linear';
  import IconStop from '~icons/solar/stop-circle-linear';
  import { aiBaseUrl } from '../../config/constants.js';
  import { createVoiceTest, VOICE_TEST_MAX_MS } from '../../lib/realtime/voiceTest.js';
  import { openTranscriptionVoiceTest } from '../../services/adminUsersApi.js';
  import { currentLanguageStore, uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';

  /** Modèle sélectionné dans la liste (identifiant), et son nom lisible. */
  export let model = '';
  export let modelName = '';
  /** Clé du fournisseur collée mais pas encore enregistrée. */
  export let providerKey = '';
  /** Le modèle n'est pas utilisable (clé manquante) : rien à essayer. */
  export let disabled = false;
  /** Traduit une réponse d'erreur du serveur : celui de l'écran hôte. */
  export let messageFor = (data) => data?.error || '';
  /** Injectable (tests). */
  export let factory = createVoiceTest;

  $: texts = $uiText.adminAi.voiceTest;
  // Deux langues, celles de l'application : c'est aussi ce que le serveur accepte.
  $: language = $currentLanguageStore === 'en' ? 'en' : 'fr';

  let state = { phase: 'idle', segments: [], level: 0, elapsedMs: 0, model: '', error: null };
  let root;

  // Le modèle, la clé et la langue sont lus AU DÉPART de l'essai : la session
  // s'ouvre sur ce que l'écran montre à cet instant.
  const test = factory({
    wsUrl: aiBaseUrl.replace(/^https?:\/\//, 'wss://') + '?intent=transcription',
    lang: () => language,
    openSession: () => openTranscriptionVoiceTest(model, providerKey, language),
    onState: (next) => {
      // L'écoute commence : le cadre où le texte s'écrit doit être à l'écran,
      // pas sous la barre d'enregistrement de la page.
      if (next.phase === 'listening' && state.phase !== 'listening') {
        tick().then(() => root?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
      }
      state = next;
    },
  });
  onDestroy(() => test.destroy());

  const clock = (ms) => {
    const seconds = Math.floor(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };

  $: busy = state.phase === 'starting' || state.phase === 'finishing';
  $: listening = state.phase === 'listening';
  $: shown = state.segments.length > 0 || listening || state.phase === 'finishing';
  $: heardName = $uiText.adminAi.modelNames[state.model] || modelName || state.model;
  $: errorText = !state.error
    ? ''
    : state.error.code === 'session_refused'
      ? messageFor(state.error.data)
      : state.error.code === 'provider_error'
        ? fill(texts.errors.provider_error, {
            detail: state.error.data?.message || state.error.data?.code || '',
          })
        : texts.errors[state.error.code] || texts.errors.connection_failed;
</script>

<section class="vt" aria-labelledby="vt-title" bind:this={root}>
  <div class="vt-head">
    <div class="vt-text">
      <h6 class="vt-title" id="vt-title">{texts.title}</h6>
      <p class="vt-hint">{texts.hint}</p>
    </div>
    {#if listening}
      <button type="button" class="vt-btn vt-btn-stop" on:click={() => test.stop()}>
        <IconStop width="16" height="16" aria-hidden="true" />
        {texts.stop}
      </button>
    {:else}
      <button
        type="button"
        class="vt-btn"
        on:click={() => test.start()}
        disabled={disabled || busy}
      >
        <IconMic width="16" height="16" aria-hidden="true" />
        {state.phase === 'starting'
          ? texts.starting
          : state.phase === 'finishing'
            ? texts.finishing
            : state.phase === 'done' || state.phase === 'error'
              ? texts.again
              : texts.start}
      </button>
    {/if}
  </div>

  {#if listening}
    <div class="vt-meter">
      <span class="vt-level" role="img" aria-label={texts.levelLabel}>
        <span class="vt-level-bar" style:width="{Math.round(state.level * 100)}%"></span>
      </span>
      <span class="vt-clock">{clock(state.elapsedMs)} / {clock(VOICE_TEST_MAX_MS)}</span>
    </div>
  {/if}

  {#if shown}
    <p class="vt-out" role="status" aria-live="polite">
      {#each state.segments as segment (segment.id)}
        <!-- Essai terminé : plus rien n'est « en cours », même un segment que
             le modèle n'a pas mis au propre. -->
        <span class:vt-live={!segment.final && state.phase !== 'done'}>{segment.text}</span>{' '}
      {:else}
        <span class="vt-placeholder">{texts.placeholder}</span>
      {/each}
    </p>
  {/if}

  {#if state.phase === 'done'}
    {#if state.segments.length === 0}
      <p class="vt-note vt-note-warn">{texts.empty}</p>
    {/if}
    <p class="vt-note">
      {fill(texts.done, { seconds: Math.round(state.elapsedMs / 1000), model: heardName })}
    </p>
  {/if}

  {#if errorText}
    <p class="vt-error" role="alert">{errorText}</p>
  {/if}
</section>

<style>
  .vt {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 0.4rem;
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    /* La page a une barre d'enregistrement collée en bas : le défilement
       vers ce bloc s'arrête au-dessus d'elle. */
    scroll-margin-bottom: 96px;
  }
  .vt-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 1rem;
  }
  .vt-text {
    flex: 1 1 260px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }
  .vt-title {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--ink);
  }
  .vt-hint {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--ink-muted);
  }
  .vt-btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 36px;
    padding: 0 0.9rem;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--surface);
    color: var(--brand-text);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
  }
  .vt-btn:hover:not(:disabled) {
    background: rgb(var(--brand-rgb) / 0.06);
  }
  .vt-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .vt-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  .vt-btn-stop {
    border-color: var(--danger-strong);
    color: var(--danger-strong);
  }
  .vt-meter {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .vt-level {
    flex: 1;
    height: 6px;
    border-radius: 3px;
    background: var(--line);
    overflow: hidden;
  }
  .vt-level-bar {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--brand);
    transition: width 0.15s linear;
  }
  .vt-clock {
    flex: none;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    color: var(--ink-muted);
  }
  .vt-out {
    margin: 0;
    min-height: 3.2rem;
    padding: 0.7rem 0.8rem;
    border-radius: 8px;
    background: var(--surface-tint);
    font-size: 0.95rem;
    line-height: 1.55;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  /* Pas encore mis au propre : le modèle peut encore se reprendre. */
  .vt-live {
    color: var(--ink-muted);
    font-style: italic;
  }
  .vt-placeholder {
    color: var(--ink-faint);
  }
  .vt-note {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ink-muted);
  }
  .vt-note-warn {
    color: var(--warn-text);
  }
  .vt-error {
    margin: 0;
    font-size: 0.85rem;
    color: var(--danger-strong);
  }
  @media (pointer: coarse) {
    .vt-btn {
      min-height: 44px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .vt-level-bar {
      transition: none;
    }
  }
</style>
