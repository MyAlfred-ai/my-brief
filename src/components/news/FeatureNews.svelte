<script context="module">
  import McpMiaSchema from './McpMiaSchema.svelte';

  /** Schéma animé de chaque nouveauté (MAJOR_FEATURES[].schema). */
  export const SCHEMAS = { 'mcp-mia': McpMiaSchema };

  /** Délai avant d'ouvrir : la page se pose d'abord. */
  export const OPEN_DELAY_MS = 1200;

  /** Premier mot du nom, jamais une adresse email (comptes créés sans nom). */
  export function firstName(name) {
    const first = String(name || '')
      .trim()
      .split(/\s+/)[0];
    return first && !first.includes('@') ? first : '';
  }
</script>

<script>
  /**
   * Fenêtre « Quoi de neuf » des nouveautés MAJEURES — montrée une seule fois à
   * chaque compte, d'elle-même (config/majorFeatures.js dit quoi, à qui, et
   * pourquoi). Même principe et même anatomie que celle de MIA : un en-tête
   * « Quoi de neuf, {prénom} ? », les nouveautés côte à côte — chacune avec
   * son schéma animé, deux phrases et « Aller voir » —, « J'ai compris » en
   * pied.
   *
   * Quand s'ouvrir : compte connecté, l'accueil (WelcomeModal) déjà passé sur
   * ce navigateur, et JAMAIS pendant un enregistrement — elle attend la fin de
   * la réunion. Dès qu'elle s'ouvre, le serveur apprend qu'elle a été vue :
   * fermée par la croix, Échap ou un clic à côté, elle ne revient pas.
   *
   * Montée par l'instance « coin » de WhatsNewBadge — ni App.svelte (plafonné)
   * ni le tiroir (sa `transform` enfermerait la fenêtre). Toute erreur
   * réseau = aucune fenêtre, sans bruit.
   */
  import { onDestroy } from 'svelte';
  import IconStars from '~icons/solar/stars-minimalistic-linear';
  import IconArrow from '~icons/solar/arrow-right-linear';
  import { uiText } from '../../store.js';
  import { auth } from '../../stores/auth.js';
  import { branding } from '../../stores/branding.js';
  import { isRecordingStore } from '../../stores/recording.js';
  import { openPanel } from '../../stores/panels.js';
  import { fetchFeatureNews, markFeatureNewsSeen } from '../../services/featureNewsApi.js';
  import { planFeatureNews } from '../../config/majorFeatures.js';
  import { fill } from '../../utils/i18nFormat.js';
  import logoFallback from '../../logo.webp';

  /** Injectables (tests). */
  export let fetchNews = fetchFeatureNews;
  export let markSeen = markFeatureNewsSeen;
  export let welcomeDone = () => {
    try {
      return !!localStorage.getItem('mybrief_welcome_shown');
    } catch {
      return true;
    }
  };
  export let delay = OPEN_DELAY_MS;

  let checkedFor = '';
  let plan = null;
  let open = false;
  let dialog;
  let timer;

  $: user = $auth.status === 'authenticated' ? $auth.user : null;
  $: if (user?.email && checkedFor !== user.email) schedule(user.email);
  // Prête mais une réunion tourne : elle attend la fin.
  $: if (plan && !open && !$isRecordingStore) show();

  $: texts = $uiText.featureNews;
  $: logo = $branding.logo || logoFallback;
  $: name = firstName(user?.name);
  $: count = plan?.show.length || 0;

  function schedule(email) {
    checkedFor = email;
    plan = null;
    open = false;
    clearTimeout(timer);
    timer = setTimeout(() => check(email), delay);
  }

  async function check(email) {
    if (!welcomeDone()) return;
    let res;
    try {
      res = await fetchNews();
    } catch {
      return;
    }
    if (!res?.ok || checkedFor !== email) return;
    const next = planFeatureNews({
      seen: res.data?.seen || [],
      since: res.data?.since || null,
      isAdmin: user?.role === 'admin',
      conditions: res.data?.conditions || {},
    });
    if (next.show.length) plan = next;
  }

  function show() {
    open = true;
    // Vue = à ne plus montrer, même fermée sans clic (et sur les autres appareils).
    Promise.resolve()
      .then(() => markSeen(plan.pending))
      .catch(() => {});
    queueMicrotask(() => dialog?.focus());
  }

  function close() {
    open = false;
    plan = null;
  }

  function go(feature) {
    close();
    openPanel(feature.target.panel, feature.target.section);
  }

  function onKeydown(event) {
    if (open && event.key === 'Escape') close();
  }

  onDestroy(() => clearTimeout(timer));
</script>

<svelte:window on:keydown={onKeydown} />

{#if open && plan}
  <div class="fnw-backdrop" on:click|self={close} role="presentation">
    <div
      class="fnw-dialog"
      class:is-single={count === 1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feature-news-title"
      aria-describedby="feature-news-sub"
      tabindex="-1"
      bind:this={dialog}
      data-testid="feature-news"
    >
      <header class="fnw-head">
        <span class="fnw-head-icon" aria-hidden="true"><IconStars /></span>
        <div class="fnw-head-text">
          <h2 id="feature-news-title" class="fnw-title">
            {name ? fill(texts.titleNamed, { name }) : texts.title}
          </h2>
          <p id="feature-news-sub" class="fnw-sub">
            {count === 1 ? texts.subtitleOne : fill(texts.subtitleMany, { count })}
          </p>
        </div>
        <button class="fnw-x" type="button" on:click={close} aria-label={texts.close}>✕</button>
      </header>

      <div class="fnw-cards" style="--count: {count}">
        {#each plan.show as feature, i (feature.id)}
          {@const item = texts.items[feature.id]}
          <article class="fnw-card" style="--i: {i}" aria-labelledby="feature-news-card-{i}">
            {#if SCHEMAS[feature.schema] && item?.schema}
              <svelte:component this={SCHEMAS[feature.schema]} t={item.schema} {logo} />
            {/if}
            <div class="fnw-card-body">
              <h3 id="feature-news-card-{i}" class="fnw-card-title">{item?.title || ''}</h3>
              <p class="fnw-card-text">{item?.texts?.[feature.target.variant] || ''}</p>
            </div>
            <button class="fnw-go" type="button" on:click={() => go(feature)}>
              {texts.go}
              <IconArrow aria-hidden="true" />
            </button>
          </article>
        {/each}
      </div>

      <footer class="fnw-foot">
        <button class="fnw-ok" type="button" on:click={close}>{texts.ok}</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .fnw-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(6px);
    animation: fnw-fade 0.25s ease-out;
  }
  .fnw-dialog {
    width: 100%;
    max-width: 980px;
    max-height: calc(100dvh - 48px);
    overflow-y: auto;
    box-sizing: border-box;
    padding: 22px 24px 18px;
    border-radius: 16px;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 30px 80px rgba(15, 23, 42, 0.22);
    animation: fnw-rise 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
    outline: none;
  }
  .fnw-dialog.is-single {
    max-width: 620px;
  }

  .fnw-head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 18px;
  }
  .fnw-head-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 12px;
    background: rgba(var(--brand-rgb), 0.12);
    color: var(--brand-text);
  }
  .fnw-head-icon :global(svg) {
    width: 20px;
    height: 20px;
  }
  .fnw-head-text {
    flex: 1;
    min-width: 0;
  }
  .fnw-title {
    margin: 0;
    font-size: 1.3rem;
    line-height: 1.25;
  }
  .fnw-sub {
    margin: 2px 0 0;
    color: var(--ink-muted);
    font-size: 0.92rem;
  }
  .fnw-x {
    flex: none;
    width: 44px;
    height: 44px;
    margin: -8px -10px 0 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-muted);
    font-size: 1rem;
    cursor: pointer;
  }
  .fnw-x:hover {
    background: var(--surface-tint, rgba(15, 23, 42, 0.05));
  }

  .fnw-cards {
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
    gap: 16px;
  }
  .fnw-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: var(--surface);
    animation: fnw-card-in 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    animation-delay: calc(0.12s + var(--i) * 0.1s);
  }
  .fnw-card-body {
    padding: 0 4px;
  }
  .fnw-card-title {
    margin: 0 0 4px;
    font-size: 1.08rem;
  }
  .fnw-card-text {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.95rem;
    line-height: 1.45;
  }
  .fnw-go {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin-top: auto;
    padding: 0 14px;
    border: 1px solid rgba(var(--brand-rgb), 0.4);
    border-radius: 10px;
    background: rgba(var(--brand-rgb), 0.08);
    color: var(--brand-text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .fnw-go:hover {
    background: rgba(var(--brand-rgb), 0.14);
  }
  .fnw-go :global(svg) {
    width: 16px;
    height: 16px;
  }

  .fnw-foot {
    display: flex;
    justify-content: flex-end;
    margin-top: 18px;
  }
  .fnw-ok {
    min-height: 44px;
    padding: 0 20px;
    border: 0;
    border-radius: 10px;
    background: var(--brand);
    color: #fff;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  @keyframes fnw-fade {
    from {
      opacity: 0;
    }
  }
  @keyframes fnw-rise {
    from {
      opacity: 0;
      transform: translateY(14px) scale(0.98);
    }
  }
  @keyframes fnw-card-in {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
  }

  /* Téléphone : feuille montée du bas, nouveautés l'une sous l'autre. */
  @media (max-width: 640px) {
    .fnw-backdrop {
      padding: 0;
      align-items: flex-end;
    }
    .fnw-dialog {
      max-height: 92dvh;
      padding: 18px 16px calc(14px + env(safe-area-inset-bottom, 0px));
      border-radius: 16px 16px 0 0;
    }
    .fnw-cards {
      grid-template-columns: minmax(0, 1fr);
    }
    .fnw-ok {
      width: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fnw-backdrop,
    .fnw-dialog,
    .fnw-card {
      animation: none;
    }
  }
</style>
