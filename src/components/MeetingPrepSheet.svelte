<script>
  /**
   * « Avant de démarrer » — ce qui se règle avant le départ, sans encombrer
   * l'accueil (WelcomeScreen, icône des réglages à côté de « Sur place / En
   * visio »). Rien n'y est obligatoire : chaque réglage existe aussi pendant
   * la réunion.
   *
   *   - Tag : il règle les destinataires et le dossier du compte rendu. La
   *     réunion n'existe pas encore : le tag attend (`tagId`, que l'accueil
   *     transmet à App → pendingTagId, posé dès que la réunion a son id).
   *   - Micro : le même réglage que Réglages → Micro et
   *     son (stores/audioDevices.js), sur cet appareil. Sans autorisation du
   *     micro, le navigateur ne donne pas les noms des appareils : un bouton la
   *     demande, rien d'autre ne s'ouvre.
   *   - Alfred : allumé ou non pour CETTE réunion (stores/aiHelp.js →
   *     aiHelpStartDraft) ; affiché seulement si le compte y a droit.
   *
   * Le titre n'y est pas : il est rédigé avec le compte rendu, et se renomme
   * ensuite. La langue parlée non plus : c'est celle de l'application (Mon
   * profil), que la transcription suit.
   */
  import { onMount } from 'svelte';
  import { uiText } from '../store.js';
  import { audioDevices, chooseMicrophone } from '../stores/audioDevices.js';
  import { aiHelp, aiHelpStartDraft } from '../stores/aiHelp.js';
  import { openPanel } from '../stores/panels.js';
  import TagSelect from './TagSelect.svelte';
  import IconMic from '~icons/solar/microphone-2-linear';
  import IconClose from '~icons/solar/close-circle-linear';

  /** Tag choisi d'avance (lié par l'accueil). */
  export let tagId = null;
  export let busy = false;
  export let onStart = () => {};
  export let onClose = () => {};

  $: T = $uiText.prep;

  let inputs = [];
  let named = false;
  async function loadInputs() {
    try {
      const devices = (await navigator.mediaDevices?.enumerateDevices?.()) || [];
      inputs = devices.filter((device) => device.kind === 'audioinput' && device.deviceId);
      named = inputs.some((device) => device.label);
    } catch {
      inputs = [];
      named = false;
    }
  }
  async function allowMic() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Flux jetable : on voulait les noms des appareils, pas le son.
      stream.getTracks().forEach((track) => track.stop());
    } catch {}
    await loadInputs();
  }

  let dialog;
  onMount(() => {
    loadInputs();
    dialog?.focus();
  });

  $: aiOn = $aiHelpStartDraft ?? $aiHelp.preferences.start.enabled;

  function moreSettings() {
    onClose();
    openPanel('config', 'audio');
  }

  function keydown(event) {
    if (event.key === 'Escape') onClose();
  }
</script>

<svelte:window on:keydown={keydown} />

<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
<div class="mps-backdrop" on:click|self={onClose}>
  <div
    class="mps"
    role="dialog"
    aria-modal="true"
    aria-labelledby="mps-title"
    tabindex="-1"
    bind:this={dialog}
  >
    <button type="button" class="mps-close" aria-label={T.close} on:click={onClose}>
      <IconClose width="22" height="22" aria-hidden="true" />
    </button>
    <h2 class="mps-title" id="mps-title">{T.title}</h2>
    <p class="mps-sub">{T.sub}</p>

    <div class="mps-set">
      <div class="mps-row mps-row-col">
        <span class="mps-name">{T.tag}<small>{T.tagHint}</small></span>
        <TagSelect
          {tagId}
          onPick={(picked) => (tagId = picked)}
          onManage={() => {
            onClose();
            openPanel('config', 'tags');
          }}
        />
      </div>

      <div class="mps-row">
        <span class="mps-name">{T.mic}</span>
        {#if named}
          <select
            class="mps-select"
            value={$audioDevices.mic || ''}
            on:change={(event) => chooseMicrophone(event.currentTarget.value)}
            aria-label={T.mic}
          >
            <option value="">{T.micDefault}</option>
            {#each inputs as device (device.deviceId)}
              {#if device.deviceId !== 'default'}
                <option value={device.deviceId}>{device.label || device.deviceId}</option>
              {/if}
            {/each}
          </select>
        {:else}
          <button type="button" class="mps-link" on:click={allowMic}>{T.micAllow}</button>
        {/if}
      </div>

      {#if $aiHelp.available}
        <div class="mps-row">
          <span class="mps-name">{T.ai}<small>{T.aiHint}</small></span>
          <button
            type="button"
            class="mps-switch"
            role="switch"
            aria-checked={aiOn}
            aria-label={T.ai}
            on:click={() => aiHelpStartDraft.set(!aiOn)}
          ></button>
        </div>
      {/if}
    </div>

    <div class="mps-foot">
      <button type="button" class="mps-link" on:click={moreSettings}>{T.more}</button>
      <button type="button" class="mps-start" disabled={busy} on:click={onStart}>
        <IconMic width="17" height="17" aria-hidden="true" />
        {T.start}
      </button>
    </div>
  </div>
</div>

<style>
  .mps-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgb(20 12 24 / 0.42);
  }
  .mps {
    position: relative;
    width: 520px;
    max-width: 100%;
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 28px 28px 22px;
    border-radius: 16px;
    background: var(--surface);
    box-shadow: 0 24px 64px rgb(0 0 0 / 0.22);
    font-family: 'Lexend', sans-serif;
    color: var(--ink);
    outline: none;
  }
  .mps-close {
    position: absolute;
    top: 14px;
    right: 14px;
    display: inline-flex;
    padding: 4px;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-muted);
    cursor: pointer;
  }
  .mps-close:hover {
    color: var(--ink);
  }
  .mps-title {
    margin: 0;
    font-size: 21px;
    font-weight: 600;
  }
  .mps-sub {
    margin: 6px 0 0;
    font-size: 13.5px;
    color: var(--ink-muted);
  }
  .mps-set {
    margin-top: 18px;
    display: flex;
    flex-direction: column;
  }
  .mps-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 60px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
    font-size: 15px;
  }
  .mps-row:first-child {
    border-top: none;
  }
  .mps-row-col {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .mps-name small {
    display: block;
    margin-top: 2px;
    font-size: 12.5px;
    line-height: 1.4;
    color: var(--ink-muted);
  }
  .mps-select {
    max-width: 60%;
    height: 38px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    font: inherit;
    font-size: 14px;
    color: var(--ink);
  }
  .mps-switch {
    position: relative;
    flex: none;
    width: 44px;
    height: 26px;
    border: none;
    border-radius: 999px;
    background: var(--line-strong);
    cursor: pointer;
    transition: background 0.2s;
  }
  .mps-switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgb(30 20 34 / 0.25);
    transition: transform 0.2s;
  }
  .mps-switch[aria-checked='true'] {
    background: var(--brand);
  }
  .mps-switch[aria-checked='true']::after {
    transform: translateX(18px);
  }
  .mps-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 18px;
  }
  .mps-link {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    font-size: 13.5px;
    color: var(--brand);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .mps-start {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 42px;
    padding: 0 20px;
    border: none;
    border-radius: 999px;
    background: var(--brand);
    font: inherit;
    font-size: 15px;
    font-weight: 500;
    color: #fff;
    cursor: pointer;
  }
  .mps-start:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .mps-close:focus-visible,
  .mps-link:focus-visible,
  .mps-start:focus-visible,
  .mps-switch:focus-visible,
  .mps-select:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  /* Téléphone : une feuille qui monte du bas, au-dessus de la barre d'app. */
  @media (max-width: 768px) {
    .mps-backdrop {
      align-items: flex-end;
      padding: 0;
      z-index: 8800;
    }
    .mps {
      width: 100%;
      border-radius: 18px 18px 0 0;
      padding-bottom: calc(22px + var(--safe-bottom, 0px));
    }
  }
</style>
