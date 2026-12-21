<script>
  /**
   * Avatar cerclé du crédit de temps : UserAvatar entouré d'un anneau qui se
   * vide au fil du mois. Il a remplacé la carte « Temps de réunion » du bas de
   * la colonne de gauche — le reste du mois se lit en un coup d'œil, là où l'on
   * cherche déjà son compte, sans 75 px de carte permanente.
   *
   * L'anneau se remplit de ce qui RESTE (plein au début du mois, vide à la
   * fin), dans les tons de `creditTone` : la même couleur que la jauge de
   * « Usage & crédits » et que les anneaux d'Administration → Crédit de temps.
   * La couleur n'est jamais seule à le dire : la carte du compte et « Usage & crédits »
   * écrivent le reste en toutes lettres.
   *
   * Sous le rond, une étiquette ÉCRIT ce qui reste (« 3 h 19 », « 45 min ») :
   * l'anneau seul ne se lisait pas — un arc ambre sur un rond orange, sans
   * chiffre, ne dit pas combien. C'est elle qui rend le quota explicite là où
   * aucun texte n'accompagne l'avatar (barre d'app du téléphone, colonne
   * repliée). Texte foncé sur blanc, bordée du ton : lisible quel que soit le
   * ton ; épuisée, elle passe en rouge plein, « 0 min ». Elle prend la place
   * de la pastille du fournisseur de connexion, qui tombait au même coin — le
   * fournisseur reste dans l'infobulle et sur la carte du compte.
   *
   * Sans quota (ou avant la réponse du serveur), ni anneau ni étiquette — mais
   * la boîte garde sa taille : l'avatar ne saute pas quand le quota arrive.
   *
   * Décoratif pour les lecteurs d'écran : le bouton qui le porte se nomme
   * lui-même.
   */
  import UserAvatar from './UserAvatar.svelte';
  import { quotaNow } from '../../stores/quota.js';
  import { uiText } from '../../store.js';
  import { formatMinutesShort } from '../../utils/quotaFormat.js';

  export let initials = '';
  export let picture = '';
  export let provider = '';
  export let title = '';
  /** Diamètre du rond, en px ; l'anneau l'entoure de 4 px. */
  export let size = 32;

  const STROKE = 2.5;

  $: box = size + 8;
  $: center = box / 2;
  $: radius = (box - STROKE) / 2;
  $: circumference = 2 * Math.PI * radius;
  $: offset = circumference * (1 - $quotaNow.remainingRatio);
  $: left = $quotaNow.limited ? formatMinutesShort($quotaNow.remainingMinutes, $uiText.quota) : '';
</script>

<span class="cav cav-{$quotaNow.tone || 'none'}" style="--cav-box: {box}px">
  {#if $quotaNow.limited}
    <svg class="cav-ring" viewBox="0 0 {box} {box}" aria-hidden="true">
      <circle class="cav-track" cx={center} cy={center} r={radius} />
      <circle
        class="cav-fill"
        cx={center}
        cy={center}
        r={radius}
        style="stroke-dasharray: {circumference}; stroke-dashoffset: {offset}"
      />
    </svg>
  {/if}
  <UserAvatar {initials} {picture} provider={left ? '' : provider} {title} {size} />
  {#if left}
    <span class="cav-left" aria-hidden="true">{left}</span>
  {/if}
</span>

<style>
  .cav {
    --cav-accent: var(--credit-high);
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--cav-box);
    height: var(--cav-box);
    flex-shrink: 0;
  }
  .cav-mid {
    --cav-accent: var(--credit-mid);
  }
  .cav-low {
    --cav-accent: var(--credit-low);
  }
  .cav-out {
    --cav-accent: var(--credit-out);
  }

  .cav-ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .cav-track {
    fill: none;
    stroke: var(--viz-track);
    stroke-width: 2.5;
  }
  /* Épuisé : plus rien à remplir, la piste elle-même vire au rouge. */
  .cav-out .cav-track {
    stroke: var(--danger-line);
  }
  .cav-fill {
    fill: none;
    stroke: var(--cav-accent);
    stroke-width: 2.5;
    stroke-linecap: round;
    transition:
      stroke-dashoffset 0.6s cubic-bezier(0.33, 1, 0.68, 1),
      stroke 0.3s;
  }
  /* Un trait de longueur nulle à bouts ronds se dessine en point. */
  .cav-out .cav-fill {
    stroke-linecap: butt;
  }
  /* Posée à cheval sur le bas de l'anneau, centrée : elle déborde de la boîte
     de quelques pixels, comme la pastille qu'elle remplace. */
  .cav-left {
    position: absolute;
    left: 50%;
    bottom: -6px;
    transform: translateX(-50%);
    box-sizing: border-box;
    height: 15px;
    padding: 0 4px;
    border: 1.5px solid var(--cav-accent);
    border-radius: 999px;
    background: var(--mb-bg-surface);
    color: var(--mb-text-primary);
    font-family: 'Lexend', sans-serif;
    font-size: 9.5px;
    font-weight: 600;
    line-height: 12px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .cav-out .cav-left {
    background: var(--credit-out);
    color: #fff;
  }
  @media (prefers-reduced-motion: reduce) {
    .cav-fill {
      transition: none;
    }
  }
</style>
