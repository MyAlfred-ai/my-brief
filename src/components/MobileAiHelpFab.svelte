<script>
  /**
   * Le bouton flottant d'Alfred, au téléphone, hors réunion : relire ce qu'il
   * a dit pendant la réunion ouverte. Troisième de la rangée, avec « Notes » et
   * « Actions » (MobileMeetingOverlays), et dans sa teinte — comme les trois
   * commandes de la barre pendant la réunion.
   *
   * Sa relecture était un onglet de la barre des documents ; elle s'ouvre
   * désormais en feuille, comme les notes et les actions (2026-12-16). Le
   * bouton n'existe que s'il est intervenu : une réunion sans Aide IA garde
   * ses deux boutons.
   *
   * La feuille reprend la coquille plein écran des deux autres
   * (.mobile-actions-modal-*) : safe areas, animation, fermeture par la croix,
   * le fond ou Échap. Elle est téléportée dans <body> : le bouton vit dans la
   * rangée flottante (position fixe, z 50), qui la tenait sous la barre du
   * haut.
   */
  import { uiText } from '../store.js';
  import { aiHelp, aiHelpEnded, aiHelpHistoryItems } from '../stores/aiHelp.js';
  import AiHelpHistory from './aiHelp/AiHelpHistory.svelte';
  import AiOrb from './aiHelp/AiOrb.svelte';
  import { portal } from '../utils/portal.js';

  /** La réunion affichée (`historyItems`). */
  export let meeting = null;

  let open = false;

  $: T = $uiText.aiHelp;
  $: name = $aiHelp.wakeWord || T.name;
  $: told = aiHelpHistoryItems(meeting, $aiHelpEnded).length > 0;
  // La réunion change, ou n'a plus rien à relire : la feuille ne reste pas.
  $: if (!told) open = false;

  function onKeydown(e) {
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    open = false;
  }
</script>

<svelte:window on:keydown={onKeydown} />

{#if told}
  <button
    type="button"
    class="mobile-alfred-fab"
    data-zone="alfred"
    aria-haspopup="dialog"
    on:click={() => (open = true)}
  >
    <AiOrb state="listen" size={22} />
    <span class="mobile-fab-label">{name}</span>
  </button>
{/if}

{#if open}
  <div
    class="mobile-actions-modal-overlay"
    use:portal
    role="dialog"
    aria-modal="true"
    aria-labelledby="mobile-alfred-modal-title"
  >
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="mobile-actions-modal-backdrop" on:click|self={() => (open = false)}></div>
    <div class="mobile-actions-modal" role="document">
      <div class="mobile-actions-modal-header">
        <h2
          class="mobile-actions-modal-title mobile-alfred-modal-title"
          id="mobile-alfred-modal-title"
        >
          <AiOrb state="listen" size={22} />
          {name}
        </h2>
        <button
          class="mobile-actions-modal-close"
          on:click={() => (open = false)}
          aria-label={T.close}
        >
          ✕
        </button>
      </div>
      <div class="mobile-alfred-modal-body">
        <AiHelpHistory {meeting} head={false} />
      </div>
    </div>
  </div>
{/if}
