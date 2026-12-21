<script>
  /**
   * Un menu d'actions : UN bouton « ⋯ », et derrière lui des actions NOMMÉES,
   * chacune avec son pictogramme.
   *
   * Né des infographies du résumé (2026-12-16) : sous chaque miniature, trois
   * icônes de 24 px sans nom — télécharger, régénérer, supprimer —, donc six à
   * deux infographies, qu'il fallait survoler une à une pour les comprendre.
   * Un menu dit chaque action en toutes lettres, n'occupe qu'un bouton, et
   * sépare ce qui détruit du reste.
   *
   * `items` : `{ key, label, icon?, onSelect, danger?, disabled?, href?,
   * download? }`. Avec `href`, l'action est un LIEN (téléchargement d'une image
   * déjà là) : son clic passe quand même par `onSelect(event)`, qui peut le
   * détourner (application installée).
   *
   * Le menu est téléporté dans <body> et posé en position fixe sous son
   * bouton : rendu sur place, il serait rogné par le défilement du compte
   * rendu. Il se referme d'un choix, d'Échap (le focus revient au bouton),
   * d'un clic ailleurs, ou si la fenêtre change de taille. Les flèches
   * parcourent les actions.
   */
  import { tick } from 'svelte';
  import { portal } from '../../utils/portal.js';
  import IconDots from '~icons/solar/menu-dots-bold';

  /** Ce que le bouton ouvre — son nom accessible, et son infobulle. */
  export let label = '';
  /** @type {{key: string, label: string, icon?: any, onSelect?: (event: Event) => void,
   *   danger?: boolean, disabled?: boolean, href?: string, download?: string}[]} */
  export let items = [];

  const WIDTH = 216;
  const GAP = 6;
  const EDGE = 8;

  let open = false;
  let trigger;
  let menu;
  let x = 0;
  let y = 0;

  const entries = () => [...(menu?.querySelectorAll('[role="menuitem"]') || [])];

  async function show() {
    const box = trigger.getBoundingClientRect();
    // Aligné sur le bord droit du bouton : il vit au bord droit du document.
    x = Math.max(EDGE, Math.min(box.right - WIDTH, window.innerWidth - WIDTH - EDGE));
    y = box.bottom + GAP;
    open = true;
    await tick();
    // Pas la place dessous : au-dessus du bouton.
    const height = menu?.offsetHeight || 0;
    if (height && y + height > window.innerHeight - EDGE)
      y = Math.max(EDGE, box.top - height - GAP);
    entries()[0]?.focus();
  }

  function close(refocus = false) {
    if (!open) return;
    open = false;
    if (refocus) trigger?.focus();
  }

  function pick(item, event) {
    if (item.disabled) {
      event.preventDefault();
      return;
    }
    item.onSelect?.(event);
    // Un lien doit rester dans la page le temps que le navigateur le suive : un
    // lien retiré pendant son clic n'est plus téléchargé.
    if (item.href) setTimeout(() => close(), 0);
    else close();
  }

  function onKeydown(event) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const list = entries();
    const at = list.indexOf(document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    list[(at + step + list.length) % list.length]?.focus();
  }

  function onWindowClick(event) {
    if (!open) return;
    if (menu?.contains(event.target) || trigger?.contains(event.target)) return;
    close();
  }
</script>

<svelte:window on:keydown={onKeydown} on:click={onWindowClick} on:resize={() => close()} />

<button
  type="button"
  class="am-trigger"
  class:am-open={open}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-label={label}
  title={label}
  bind:this={trigger}
  on:click={() => (open ? close() : show())}
>
  <IconDots width="16" height="16" aria-hidden="true" />
</button>

{#if open}
  <div
    class="am-menu"
    role="menu"
    aria-label={label}
    style="left:{x}px;top:{y}px;width:{WIDTH}px"
    use:portal
    bind:this={menu}
  >
    {#each items as item (item.key)}
      {#if item.href}
        <a
          class="am-item"
          class:am-danger={item.danger}
          role="menuitem"
          href={item.href}
          download={item.download}
          on:click={(event) => pick(item, event)}
        >
          {#if item.icon}
            <svelte:component this={item.icon} width="17" height="17" aria-hidden="true" />
          {/if}
          <span>{item.label}</span>
        </a>
      {:else}
        <button
          type="button"
          class="am-item"
          class:am-danger={item.danger}
          role="menuitem"
          aria-disabled={item.disabled ? 'true' : null}
          on:click={(event) => pick(item, event)}
        >
          {#if item.icon}
            <svelte:component this={item.icon} width="17" height="17" aria-hidden="true" />
          {/if}
          <span>{item.label}</span>
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .am-trigger {
    flex: none;
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    transition:
      background 0.15s,
      color 0.15s;
  }
  .am-trigger:hover,
  .am-open {
    background: var(--brand-soft-12);
    color: var(--brand-text-strong);
  }
  .am-trigger:focus-visible,
  .am-item:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  /* Au-dessus du document et de ses surcouches ; sous les fenêtres modales. */
  .am-menu {
    position: fixed;
    z-index: 900;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    border: 1px solid var(--line-strong);
    border-radius: 14px;
    background: var(--surface);
    box-shadow:
      0 18px 40px -16px rgb(0 0 0 / 0.3),
      0 2px 6px rgb(0 0 0 / 0.06);
    font-family: 'Lexend', sans-serif;
    animation: am-in 0.14s ease-out;
  }
  .am-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 38px;
    padding: 0 12px 0 10px;
    border: none;
    border-radius: 9px;
    background: transparent;
    color: var(--ink);
    font-family: inherit;
    font-size: 13.5px;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .am-item:hover {
    background: var(--brand-secondary-soft-12);
  }
  .am-item[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }
  .am-item[aria-disabled='true']:hover {
    background: transparent;
  }
  /* Ce qui détruit est à part : un filet le sépare, et il a sa teinte. */
  .am-danger {
    color: var(--danger-text);
  }
  .am-danger:hover {
    background: var(--danger-bg);
  }
  .am-item:not(.am-danger) + .am-danger {
    margin-top: 9px;
  }
  .am-item:not(.am-danger) + .am-danger::before {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    top: -5px;
    border-top: 1px solid var(--line);
  }
  @keyframes am-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  @media (pointer: coarse) {
    .am-trigger {
      width: 44px;
      height: 44px;
    }
    .am-item {
      min-height: 46px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .am-menu {
      animation: none;
    }
  }
</style>
