<script>
  /**
   * Un témoin d'envoi : l'enveloppe (résumé envoyé par mail) ou le dossier
   * (résumé déposé), avec une coche au coin — « c'est fait ».
   *
   * Ce sont les deux icônes de « Mes tags » (TagsPanel), qui y disent « ce tag
   * a ses destinataires / son dossier » ; la coche les fait passer de la règle
   * au geste accompli. Même logique de couleur : à la couleur du tag quand sa
   * règle a servi, gris (`--ink-faint`) pour les réglages habituels.
   *
   * La coche est cerclée de la couleur du fond pour se détacher de l'icône
   * qu'elle chevauche : le porteur règle `--di-ring` (ligne sélectionnée,
   * survolée, bulle blanche…), le fond de la colonne par défaut.
   */
  import IconLetter from '~icons/solar/letter-linear';
  import IconFolder from '~icons/solar/folder-linear';

  /** @type {'email'|'storage'} */
  export let channel = 'email';
  /** Couleur du tag dont la règle a servi ; vide = réglages habituels. */
  export let color = '';
</script>

<span
  class="di"
  class:di-tag={!!color}
  style={color ? `--di-color: ${color}` : null}
  aria-hidden="true"
>
  {#if channel === 'email'}
    <IconLetter width="14" height="14" />
  {:else}
    <IconFolder width="14" height="14" />
  {/if}
  <span class="di-check">
    <svg viewBox="0 0 24 24" width="6" height="6">
      <path
        d="m5 12.5l4.5 4.5L19 7.5"
        fill="none"
        stroke="currentColor"
        stroke-width="3.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </span>
</span>

<style>
  .di {
    --di-mark: var(--ink-faint);
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: var(--di-mark);
  }
  .di-tag {
    --di-mark: var(--di-color);
  }
  /* 8 px, au coin bas-droit, débordant de 3 px : assez pour se lire comme une
     coche à taille réelle sans grossir la ligne de 34 px. */
  .di-check {
    position: absolute;
    right: -3px;
    bottom: -3px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--di-mark);
    color: var(--di-ring, var(--mb-bg-app));
    box-shadow: 0 0 0 1.5px var(--di-ring, var(--mb-bg-app));
  }
</style>
