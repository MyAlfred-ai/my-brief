<script>
  /**
   * L'accueil — aucune réunion ouverte. Un seul geste : « Démarrer ».
   *
   * Avant (jusqu'au 2026-12-13), l'accueil était un logo et une phrase ; le
   * bouton vivait dans le dock, et l'historique occupait la colonne de
   * gauche. Les maquettes validées (« Studio », épuré) en ont fait l'écran du
   * départ : le bonjour, le grand bouton, et ce qu'il faut savoir AVANT de
   * démarrer — sur place ou en visio. Le reste se règle dans « Avant de
   * démarrer » (MeetingPrepSheet), derrière l'icône des réglages : rien n'y
   * est obligatoire, tout se règle aussi pendant la réunion.
   *
   * « Sur place / En visio » ne s'affiche que là où la visio s'entend
   * (partage d'écran avec le son, ou périphérique « son de l'ordinateur »
   * réglé — lib/audio/systemAudio.js → systemAudioPath) : ailleurs, le micro
   * est seul, la question n'a pas d'objet. Le choix répond d'avance à « Quel
   * type de réunion ? » (stores/meetingType.js → presetMeetingType) ; il est
   * gardé sur l'appareil — on tient le plus souvent le même genre de réunion.
   * Le rappel du consentement, que portait cette fenêtre, est écrit ici.
   *
   * Le démarrage lui-même reste à App (`onStart`) : quota, micro, partage.
   * `busy` : l'accès au micro est en cours. Quota épuisé : le bouton le dit
   * et reste cliquable — c'est App qui explique, avec le mois de
   * renouvellement (même règle que l'ancien bouton du dock).
   *
   * Pas d'animation continue autour du bouton : une seule animation infinie
   * coûtait 50 images par seconde au téléphone (audit énergie, 2026-12-11).
   */
  import { onMount } from 'svelte';
  import { uiText } from '../store.js';
  import { auth } from '../stores/auth.js';
  import { quota } from '../stores/quota.js';
  import { audioDevices } from '../stores/audioDevices.js';
  import { presetMeetingType } from '../stores/meetingType.js';
  import { accountView } from '../utils/userIdentity.js';
  import { currentAudioCaptureSupport } from '../utils/browserAudioSupport.js';
  import { systemAudioPath } from '../lib/audio/systemAudio.js';
  import { fill } from '../utils/i18nFormat.js';
  import MeetingPrepSheet from './MeetingPrepSheet.svelte';
  import IconLock from '~icons/solar/lock-keyhole-minimalistic-linear';
  import IconTuning from '~icons/solar/tuning-2-linear';
  import IconInPerson from '~icons/solar/users-group-rounded-linear';
  import IconVisio from '~icons/solar/monitor-camera-linear';

  /** L'accès au micro est en cours (App : isRequestingMic). */
  export let busy = false;
  /** @type {(tagId: string|null) => void} démarrer, avec le tag choisi d'avance */
  export let onStart = (_tagId) => {};

  const MODE_KEY = 'mybrief_meeting_mode';
  const MODES = [
    { id: 'site', icon: IconInPerson },
    { id: 'visio', icon: IconVisio },
  ];

  $: T = $uiText.home;
  // Le prénom seul : « Bonjour Camille », pas la fiche d'état civil.
  $: name = (accountView($auth.user).name || '').split(/\s+/)[0] || null;
  $: blocked = $quota.loaded && !$quota.unlimited && $quota.exhausted;

  let visioPossible = false;
  onMount(() => {
    const capture = currentAudioCaptureSupport();
    const unsubscribe = audioDevices.subscribe((devices) => {
      visioPossible =
        systemAudioPath({
          ...capture,
          device: devices.system,
          mediaDevices: navigator.mediaDevices,
        }) !== 'none';
    });
    return unsubscribe;
  });

  let mode = (() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'visio' ? 'visio' : 'site';
    } catch {
      return 'site';
    }
  })();
  function pickMode(next) {
    mode = next;
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {}
  }

  let prepOpen = false;
  /** Tag choisi dans « Avant de démarrer », posé dès que la réunion existe. */
  let prepTag = null;

  function start() {
    if (busy) return;
    prepOpen = false;
    if (visioPossible) presetMeetingType(mode === 'visio');
    onStart(prepTag);
  }
</script>

<div class="welcome-screen">
  <div class="home">
    <h1 class="home-hello">{name ? fill(T.greetingNamed, { name }) : T.greeting}</h1>

    <button
      type="button"
      class="home-go"
      class:home-go-busy={busy}
      on:click={start}
      disabled={busy}
      aria-busy={busy}
      aria-label={blocked ? `${T.startAria} : ${$uiText.quota.blockedShort}` : T.startAria}
    >
      <span class="home-ring" aria-hidden="true">
        {#if busy}
          <span class="home-spinner"></span>
        {:else if blocked}
          <IconLock width="52" height="52" />
        {:else}
          <!-- Le micro dessiné pour MyBrief (maquette du 2026-12-12) : capsule
               pleine, arceau et pied au trait. -->
          <svg width="64" height="64" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8.25" y="2.25" width="7.5" height="12.5" rx="3.75" fill="currentColor" />
            <path
              d="M5 11.25a7 7 0 0 0 14 0M12 18.25v3M8.75 21.25h6.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
            />
          </svg>
        {/if}
      </span>
      <span class="home-go-label">
        {busy ? T.starting : blocked ? $uiText.quota.blockedShort : T.start}
      </span>
    </button>

    <div class="home-modes">
      {#if visioPossible}
        <div class="home-seg" role="group" aria-label={T.modeLabel}>
          {#each MODES as item (item.id)}
            <button
              type="button"
              aria-pressed={mode === item.id}
              title={item.id === 'visio' ? T.visioHint : T.inPersonHint}
              on:click={() => pickMode(item.id)}
            >
              <svelte:component this={item.icon} width="17" height="17" aria-hidden="true" />
              {item.id === 'visio' ? T.visio : T.inPerson}
            </button>
          {/each}
        </div>
      {/if}
      <button
        type="button"
        class="home-options"
        aria-label={T.options}
        title={T.options}
        aria-haspopup="dialog"
        on:click={() => (prepOpen = true)}
      >
        <IconTuning width="18" height="18" aria-hidden="true" />
      </button>
    </div>

    <p class="home-hint">
      {#if visioPossible}{mode === 'visio' ? T.visioHint : T.inPersonHint}{/if}
      <span class="home-consent">{T.consent}</span>
    </p>
  </div>
</div>

{#if prepOpen}
  <MeetingPrepSheet
    bind:tagId={prepTag}
    {busy}
    onStart={start}
    onClose={() => (prepOpen = false)}
  />
{/if}

<style>
  /* L'écran du départ : centré, aéré. Le violet est réservé à ce qui se
     clique — le grand bouton, le choix actif, l'icône des options. */
  .home {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    padding: 24px 24px 12vh;
    text-align: center;
    font-family: 'Lexend', sans-serif;
  }
  .home-hello {
    margin: 0;
    font-size: clamp(34px, 5vw, 46px);
    font-weight: 300;
    letter-spacing: -0.03em;
    line-height: 1.1;
    color: var(--ink);
    text-wrap: balance;
  }

  .home-go {
    margin-top: 52px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 26px;
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: var(--brand);
    cursor: pointer;
  }
  .home-go:disabled {
    cursor: progress;
  }
  .home-ring {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 148px;
    height: 148px;
    border-radius: 50%;
    background: linear-gradient(140deg, var(--brand), var(--brand-secondary));
    color: #fff;
    box-shadow: 0 30px 58px -22px rgb(var(--brand-rgb) / 0.6);
    transition: transform 0.2s ease;
  }
  /* Deux halos immobiles : l'onde d'un micro, sans rien qui tourne en boucle. */
  .home-ring::before,
  .home-ring::after {
    content: '';
    position: absolute;
    border-radius: 50%;
    pointer-events: none;
  }
  .home-ring::before {
    inset: -14px;
    box-shadow: 0 0 0 1px rgb(var(--brand-secondary-rgb) / 0.22);
  }
  .home-ring::after {
    inset: -30px;
    box-shadow: 0 0 0 1px rgb(var(--brand-secondary-rgb) / 0.1);
  }
  .home-go:hover:not(:disabled) .home-ring {
    transform: scale(1.04);
  }
  .home-go:focus-visible {
    outline: none;
  }
  .home-go:focus-visible .home-ring {
    box-shadow:
      0 0 0 4px var(--surface),
      0 0 0 7px var(--brand);
  }
  .home-go-label {
    font-size: 17px;
    font-weight: 500;
  }
  .home-spinner {
    width: 44px;
    height: 44px;
    border: 3px solid rgb(255 255 255 / 0.35);
    border-top-color: #fff;
    border-radius: 50%;
    animation: home-spin 0.9s linear infinite;
  }
  @keyframes home-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .home-modes {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 34px;
  }
  .home-seg {
    display: inline-flex;
    padding: 4px;
    border-radius: 999px;
    background: var(--brand-soft-12);
  }
  .home-seg button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: 999px;
    background: none;
    font: inherit;
    font-size: 14px;
    color: var(--ink-soft);
    white-space: nowrap;
    cursor: pointer;
  }
  .home-seg button:hover {
    color: var(--ink);
  }
  .home-seg button[aria-pressed='true'] {
    background: var(--surface);
    color: var(--ink);
    font-weight: 500;
    box-shadow: 0 1px 3px rgb(30 20 34 / 0.14);
  }
  .home-options {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border: none;
    border-radius: 50%;
    background: var(--surface);
    color: var(--ink-soft);
    box-shadow: inset 0 0 0 1px var(--line);
    cursor: pointer;
    transition:
      box-shadow 0.15s,
      color 0.15s;
  }
  .home-options:hover {
    box-shadow: inset 0 0 0 1.5px var(--brand);
    color: var(--brand);
  }
  .home-seg button:focus-visible,
  .home-options:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .home-hint {
    max-width: 440px;
    margin: 18px 0 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--ink-muted);
    text-wrap: balance;
  }
  .home-consent {
    display: block;
    margin-top: 2px;
  }

  @media (max-width: 768px) {
    .home {
      padding-bottom: 8vh;
    }
    .home-go {
      margin-top: 40px;
    }
    .home-ring {
      width: 132px;
      height: 132px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .home-ring {
      transition: none;
    }
  }
</style>
