<script>
  /**
   * La ligne « Sons et voix » des réglages du panneau d'Alfred : couper ou
   * rétablir, pour CETTE réunion, ses sons et sa voix — qui se tait aussitôt.
   *
   * Trois états, dits en toutes lettres sous le titre :
   *   - activés : un clic coupe tout pour cette réunion ;
   *   - coupés : un clic les rétablit ;
   *   - VERROUILLÉS par le navigateur : la page n'a reçu aucun geste et Chrome
   *     la tient muette (utils/chime.js). Le clic est ce geste : il
   *     déverrouille, sans rien couper.
   *
   * C'était une cloche de 32 px dans la pastille du dock, puis dans l'en-tête
   * du pupitre : trois états sur une icône sans nom, qu'il fallait survoler
   * pour comprendre (signalé le 2026-12-16). Ce qui se règle pour toutes les
   * réunions vit dans Réglages → Aide IA.
   */
  import { uiText } from '../../store.js';
  import { aiHelp, setAiHelpSound } from '../../stores/aiHelp.js';
  import { aiHelpAudioLocked, unlockAiHelpAudio } from '../../utils/chime.js';
  import AiIcon from './AiIcon.svelte';

  $: T = $uiText.aiHelp;
  $: on = $aiHelp.sound;
  $: locked = on && $aiHelpAudioLocked;
  $: hint = locked ? T.soundLocked : on ? T.soundOnHint : T.soundOffHint;

  async function click() {
    if (locked) {
      await unlockAiHelpAudio();
      return;
    }
    setAiHelpSound(!on);
  }
</script>

<button
  type="button"
  class="aisb"
  class:aisb-on={on && !locked}
  role="switch"
  aria-checked={on}
  on:click={click}
>
  <span class="aisb-icon" class:aisb-warn={locked}>
    <AiIcon name={on ? 'bell' : 'bellOff'} size={19} />
  </span>
  <span class="aisb-text">
    <span class="aisb-title">{T.soundTitle}</span>
    <span class="aisb-hint">{hint}</span>
  </span>
  <span class="aisb-switch" aria-hidden="true"></span>
</button>

<style>
  .aisb {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    box-sizing: border-box;
    min-height: 58px;
    padding: 8px 12px 8px 10px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    font-family: 'Lexend', sans-serif;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.18s;
  }
  .aisb:hover {
    border-color: var(--ai-line);
  }
  .aisb:focus-visible {
    outline: 2px solid var(--ai-ink);
    outline-offset: 2px;
  }
  .aisb-icon {
    width: 34px;
    height: 34px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: var(--surface-tint);
    color: var(--mb-text-secondary);
  }
  .aisb-on .aisb-icon {
    background: var(--ai-soft-strong);
    color: var(--ai-ink);
  }
  /* Verrouillé par le navigateur : la teinte d'avertissement. */
  .aisb-icon.aisb-warn {
    background: var(--warn-bg);
    color: var(--warn-text);
  }
  .aisb-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .aisb-title {
    font-size: calc(13.5px * var(--ai-scale, 1));
    font-weight: 600;
    color: var(--ink);
  }
  .aisb-hint {
    font-size: calc(11.5px * var(--ai-scale, 1));
    line-height: 1.4;
    color: var(--mb-text-secondary);
  }
  .aisb-switch {
    position: relative;
    width: 44px;
    height: 26px;
    flex: none;
    border-radius: 13px;
    background: var(--ink-faint);
    transition: background 0.2s;
  }
  .aisb-switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
    transition: transform 0.2s;
  }
  .aisb-on .aisb-switch {
    background: var(--ai);
  }
  .aisb-on .aisb-switch::after {
    transform: translateX(18px);
  }
  @media (prefers-reduced-motion: reduce) {
    .aisb-switch,
    .aisb-switch::after {
      transition: none;
    }
  }
</style>
