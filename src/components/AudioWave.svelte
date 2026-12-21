<script context="module">
  /**
   * Trace partagée entre les montages : le dock démonte l'onde à la pause et
   * la remonte à la reprise — la trace continue au lieu de repartir de zéro.
   * Réinitialisée quand l'analyser change : App en crée un par réunion.
   */
  import { createHistory, createLevelTracker, rmsOfBytes, STEP_MS } from '../utils/waveHistory.js';

  let sharedAnalyser = null;
  const history = createHistory();
  let tracker = createLevelTracker();
</script>

<script>
  /**
   * Onde sonore — la trace du son qui défile, comme un mémo vocal.
   *
   * Chaque STEP_MS, une barre naît au bord droit avec le niveau du moment ;
   * les précédentes glissent vers la gauche et s'estompent avant de sortir.
   * On lit ainsi ce qui vient de se passer — un silence, une prise de parole,
   * une voix qui monte — là où l'ancien spectre symétrique, figé au centre,
   * ne montrait que l'instant. Le calcul du niveau (RMS, auto-gain, gate)
   * vit dans utils/waveHistory.js ; ici, le rythme et le rendu.
   *
   * Une image par pas, pas une par rafraîchissement d'écran : la piste avance
   * d'un cran (4 px) toutes les STEP_MS. Elle glissait entre deux barres à
   * chaque image (requestAnimationFrame, 60 à 120 par seconde) : pendant toute
   * la réunion, sur un téléphone tenu allumé, l'écran ne restait jamais
   * immobile — au banc, l'onde seule doublait le CPU de la page. Le niveau, lui,
   * est toujours lu SAMPLES_PER_STEP fois par pas : le pic retenu et l'auto-gain
   * (utils/waveHistory.js) se comportent comme à 60 images par seconde.
   *
   * Le conteneur donne la largeur (la piste, ancrée à droite, déborde à
   * gauche, coupée) et la hauteur des barres (.wave-bar : 34 px dans le dock,
   * 22 px dans la barre du téléphone) ; l'amplitude est un scaleY par barre.
   * Sans analyser (micro pas encore ouvert, test) : des barres CSS ondulent
   * à hauteurs fixes.
   *
   * Ne tourne que VISIBLE à l'écran : le dock et la barre du téléphone portent
   * chacun une onde, montées ensemble pendant la réunion, l'une masquée par une
   * media query. Les deux boucles tournaient, et comme elles nourrissent la
   * même trace (module), l'onde visible recevait deux barres par pas et
   * défilait deux fois trop vite. L'IntersectionObserver voit le
   * `display: none` (et l'onde sortie de l'écran) : la boucle s'arrête. Page
   * cachée (autre application, écran verrouillé) : elle s'arrête aussi —
   * requestAnimationFrame le faisait de lui-même, une minuterie non.
   */
  import { onDestroy, onMount } from 'svelte';

  export let analyser = null;
  /** Tourne seulement quand c'est vrai (pas pendant la pause). */
  export let active = false;
  /** Nom pour le lecteur d'écran (role img). */
  export let label = '';

  // Fallback (pas d'analyser) : barres CSS animées, hauteurs fixes
  const fallbackBars = [6, 12, 18, 14, 22, 16, 24, 20, 26, 22, 26, 20, 24, 16, 22, 14, 18, 12, 6];

  /** Lectures du niveau par pas : ~60 par seconde, comme l'ancienne boucle d'images. */
  const SAMPLES_PER_STEP = 4;
  const SAMPLE_MS = STEP_MS / SAMPLES_PER_STEP;

  let bars = history.items;
  let timeData = null;
  let hold = 0; // pic du pas en cours
  let lastPush = 0;
  let timer = null;
  let el;
  // Sans IntersectionObserver (jsdom, très vieux navigateur) : visible.
  let onScreen = typeof IntersectionObserver !== 'function';
  let pageVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden';

  onMount(() => {
    const onVisibility = () => (pageVisible = document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    let observer = null;
    if (!onScreen) {
      observer = new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
      });
      observer.observe(el);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
    };
  });

  function sample() {
    if (!active || !analyser) return stop();
    if (!timeData || timeData.length !== analyser.fftSize) {
      timeData = new Uint8Array(analyser.fftSize);
    }
    analyser.getByteTimeDomainData(timeData);
    hold = Math.max(hold, tracker.next(rmsOfBytes(timeData)));
    // À l'horloge, pas au compte des lectures : une minuterie retardée (page
    // chargée) ne doit pas étirer le pas. La demi-lecture de marge absorbe la
    // gigue : sans elle, 4 × 17,5 ms tombe parfois à 69,9 ms et le pas en dure 5.
    const now = performance.now();
    if (!lastPush) lastPush = now;
    if (now - lastPush >= STEP_MS - SAMPLE_MS / 2) {
      bars = history.push(hold);
      hold = 0;
      lastPush = now;
    }
  }

  function start() {
    if (analyser !== sharedAnalyser) {
      sharedAnalyser = analyser;
      bars = history.reset();
      tracker = createLevelTracker();
    } else {
      // Reprise (pause, ou l'autre onde vient de tourner) : la trace commune.
      bars = history.items;
    }
    lastPush = 0;
    hold = 0;
    if (timer === null) timer = setInterval(sample, SAMPLE_MS);
  }
  function stop() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }
  onDestroy(stop);

  $: if (active && analyser && onScreen && pageVisible) start();
  else stop();
</script>

<div class="wave" role="img" aria-label={label} bind:this={el}>
  {#if analyser}
    <div class="wave-track">
      {#each bars as b (b.id)}
        <div class="wave-bar" style="transform:scaleY({(0.08 + b.v * 0.92).toFixed(3)})"></div>
      {/each}
    </div>
  {:else}
    <div class="wave-track wave-track-css">
      {#each fallbackBars as h, i}
        <div class="wave-bar wave-bar-css" style="height:{h}px;animation-delay:{i * 0.06}s"></div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .wave {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    /* Les barres les plus anciennes s'estompent avant de sortir à gauche. */
    -webkit-mask-image: linear-gradient(to right, transparent, #000 28%);
    mask-image: linear-gradient(to right, transparent, #000 28%);
  }
  /* Ancrée à droite : la barre neuve est toujours au bord, le surplus
     déborde à gauche, coupé par le conteneur. */
  .wave-track {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    display: flex;
    align-items: center;
    gap: 2px;
  }
  /* Fallback : centré, sans défilement. */
  .wave-track-css {
    left: 0;
    justify-content: center;
  }
  /* Hauteur = amplitude maximale (surchargée par la barre du téléphone) ;
     l'amplitude réelle est un scaleY par barre — pas de transition : c'est
     l'historique qui bouge, pas la barre. */
  .wave-bar {
    width: 2px;
    height: 34px;
    max-height: 100%;
    flex: none;
    background: linear-gradient(
      to top,
      color-mix(in srgb, var(--brand) 83.9%, #ffffff),
      color-mix(in srgb, var(--brand) 36.9%, #ffffff)
    );
    border-radius: 999px;
    transform: scaleY(0.08);
    transform-origin: center;
    will-change: transform;
  }
  /* Fallback sans analyser : ondulation CSS, hauteurs inline */
  .wave-bar-css {
    animation: wave 1.2s ease-in-out infinite;
    opacity: 0.7;
  }
  @keyframes wave {
    0%,
    100% {
      transform: scaleY(0.6);
    }
    50% {
      transform: scaleY(1);
    }
  }
</style>
