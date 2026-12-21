<script>
  /**
   * Autoriser un assistant à lire ses réunions — la page où MIA, Claude ou
   * ChatGPT envoient la personne quand ils se connectent par OAuth
   * (`authorization_endpoint`, services/api/lib/mcp/oauth.js).
   *
   * Montée SEULE par main.js, sans l'application : la question doit rester la
   * seule chose à l'écran (pas de « Quoi de neuf ? » par-dessus), et rien ne
   * sert de charger les réunions pour y répondre.
   *
   * Parcours :
   *  1. pas de session → l'écran de connexion, qui revient ICI (prop `next`,
   *     et pour le SSO du plugin, utils/resumeAfterLogin.js) ;
   *  2. l'API valide la demande et dit qui la fait — client, adresse de
   *     retour, ce qui sera lisible ;
   *  3. Autoriser / Refuser → l'API rend l'adresse où repartir, avec le code
   *     ou l'erreur. La page ne construit jamais cette adresse elle-même : seule
   *     l'API sait qu'elle est bien celle que l'assistant a déclarée.
   *
   * Dans un cadre (iframe), la page refuse de proposer quoi que ce soit : une
   * autre page pourrait faire cliquer « Autoriser » à l'insu de la personne.
   */
  import { onMount } from 'svelte';
  import IconShield from '~icons/solar/shield-check-linear';
  import SignInScreen from '../auth/SignInScreen.svelte';
  import { auth, signedOut } from '../../stores/auth.js';
  import { branding, applyBrandColors } from '../../stores/branding.js';
  import { loadAuthorization, answerAuthorization } from '../../stores/mcp.js';
  import { MCP_AUTHORIZE_PARAMS } from '../../services/mcpApi.js';
  import { uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';
  // tokens.css et style.css : chargés par main.js, qui importe App (et ses
  // feuilles) même quand c'est cette page qu'il monte.

  /** Adresse de cette page, requête comprise : où revenir après connexion. */
  export let here =
    typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';
  /** Dans un cadre ? Injectable pour les tests. */
  export let framed = typeof window !== 'undefined' && window.top !== window.self;
  /** Navigation finale vers l'assistant. Injectable pour les tests. */
  export let navigate = (url) => window.location.assign(url);

  const SIGNED_OUT_ERRORS = new Set(['unauthenticated', 'auth_redirect']);

  /** loading | ready | sending | leaving | error */
  let phase = 'loading';
  let requested = false;
  let request = null;
  let errorSlug = '';
  /** Adresse où rendre la main à l'assistant après une erreur, si elle est sûre. */
  let backUrl = '';

  const params = (() => {
    const query = new URLSearchParams(here.split('?')[1] || '');
    return Object.fromEntries(MCP_AUTHORIZE_PARAMS.map((key) => [key, query.get(key) || '']));
  })();

  $: texts = $uiText.mcpAuthorize;
  $: logo = $branding.logo || '/apple-touch-icon.png';
  $: applyBrandColors($branding);
  $: signedOutNow = $auth.status === 'signed_out';
  // Dépendances en vue : la demande part dès qu'une session est possible, et
  // repart après une connexion faite sur cette page.
  $: if (!framed && !signedOutNow && !requested && phase === 'loading') load();
  $: clientName = request?.client?.name || '';
  $: abilities = request
    ? [
        texts.canAlways,
        ...(request.exposure?.summaries ? [texts.canSummaries] : []),
        ...(request.exposure?.transcripts ? [texts.canTranscripts] : []),
      ]
    : [];
  $: lifetime =
    request?.lifetimeDays > 0
      ? fill(texts.lifetimeDays, { days: request.lifetimeDays })
      : texts.lifetimeNone;
  $: errorText = framed ? texts.errors.framed : texts.errors[errorSlug] || texts.errors.unknown;

  onMount(() => {
    if (texts?.pageTitle) document.title = texts.pageTitle;
    if (framed) phase = 'error';
  });

  function fail(res) {
    errorSlug = res.error || 'unknown';
    backUrl = res.redirect || '';
    phase = 'error';
  }

  async function load() {
    requested = true;
    if (!params.client_id) {
      fail({ error: 'mcp_oauth_client_unknown' });
      return;
    }
    const res = await loadAuthorization(params);
    if (res.ok) {
      request = res.data;
      phase = 'ready';
      return;
    }
    if (SIGNED_OUT_ERRORS.has(res.error)) {
      // L'écran de connexion prend la main ; après lui, la demande repart.
      requested = false;
      signedOut();
      return;
    }
    fail(res);
  }

  async function answer(decision) {
    if (phase !== 'ready') return;
    phase = 'sending';
    const res = await answerAuthorization(params, decision);
    if (!res.ok) {
      if (SIGNED_OUT_ERRORS.has(res.error)) {
        phase = 'loading';
        requested = false;
        signedOut();
        return;
      }
      fail(res);
      return;
    }
    phase = 'leaving';
    navigate(res.redirect);
  }

  function retry() {
    errorSlug = '';
    backUrl = '';
    requested = false;
    phase = 'loading';
  }
</script>

{#if signedOutNow && !framed}
  <SignInScreen logoUrl={logo} next={here} />
{:else}
  <main class="ma-page">
    <div class="ma-card" data-testid="mcp-authorize">
      <img src={logo} alt="" class="ma-logo" />

      {#if phase === 'loading'}
        <p class="ma-status" role="status">{texts.loading}</p>
      {:else if phase === 'error'}
        <h1 class="ma-title">{texts.errorTitle}</h1>
        <p class="ma-error" role="alert">{errorText}</p>
        <div class="ma-actions">
          {#if backUrl && !framed}
            <button type="button" class="ma-secondary" on:click={() => navigate(backUrl)}>
              {texts.back}
            </button>
          {/if}
          {#if !framed && (errorSlug === 'network' || errorSlug === 'unknown')}
            <button type="button" class="ma-primary" on:click={retry}>{texts.retry}</button>
          {/if}
        </div>
      {:else}
        <h1 class="ma-title">{fill(texts.title, { client: clientName })}</h1>
        <p class="ma-lead">{fill(texts.lead, { client: clientName })}</p>
        <ul class="ma-abilities">
          {#each abilities as item (item)}
            <li>{item}</li>
          {/each}
        </ul>
        <p class="ma-readonly">
          <IconShield width="16" height="16" aria-hidden="true" />
          <span>{texts.readOnly}</span>
        </p>

        <dl class="ma-facts">
          <div>
            <dt>{texts.account}</dt>
            <dd>{request.account.email}</dd>
          </div>
          <div>
            <dt>{texts.returnTo}</dt>
            <dd data-testid="mcp-authorize-return">{request.client.redirectHost}</dd>
          </div>
        </dl>
        <p class="ma-hint">{lifetime} {texts.revokeHint}</p>
        <p class="ma-warning">{fill(texts.warning, { client: clientName })}</p>

        {#if phase === 'leaving'}
          <p class="ma-status" role="status">{fill(texts.leaving, { client: clientName })}</p>
        {:else}
          <div class="ma-actions">
            <button
              type="button"
              class="ma-secondary"
              disabled={phase !== 'ready'}
              on:click={() => answer('deny')}
            >
              {texts.deny}
            </button>
            <button
              type="button"
              class="ma-primary"
              disabled={phase !== 'ready'}
              on:click={() => answer('allow')}
            >
              {phase === 'sending' ? texts.sending : texts.allow}
            </button>
          </div>
        {/if}
      {/if}
    </div>
  </main>
{/if}

<style>
  .ma-page {
    position: fixed;
    inset: 0;
    display: flex;
    justify-content: center;
    overflow-y: auto;
    background: var(--mb-bg-app);
    padding: env(safe-area-inset-top, 0) env(safe-area-inset-right, 0)
      env(safe-area-inset-bottom, 0) env(safe-area-inset-left, 0);
  }
  .ma-card {
    /* margin:auto (et non align-items:center) : carte plus haute que
       l'écran = haut de carte atteignable, pas coupé. */
    margin: auto;
    width: 100%;
    max-width: 440px;
    padding: 2rem 1.5rem;
    box-sizing: border-box;
  }
  .ma-logo {
    display: block;
    width: 64px;
    height: 64px;
    border-radius: 12px;
    margin: 0 auto 1.25rem;
  }
  .ma-title {
    font-size: 1.3rem;
    line-height: 1.3;
    margin: 0 0 0.75rem;
    color: var(--ink);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .ma-lead,
  .ma-hint,
  .ma-warning,
  .ma-status,
  .ma-error {
    margin: 0 0 0.75rem;
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--ink-soft);
  }
  .ma-status {
    text-align: center;
    color: var(--ink-muted);
  }
  .ma-error {
    padding: 0.7rem 0.85rem;
    border-radius: 8px;
    background: var(--danger-bg);
    color: var(--danger-text);
  }
  .ma-abilities {
    margin: 0 0 0.9rem;
    padding-left: 1.2rem;
    font-size: 0.92rem;
    line-height: 1.55;
    color: var(--ink);
  }
  .ma-readonly {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    margin: 0 0 1rem;
    padding: 0.65rem 0.8rem;
    border-radius: 8px;
    background: var(--success-bg);
    border: 1px solid var(--success-line);
    color: var(--success-text);
    font-size: 0.86rem;
    line-height: 1.45;
  }
  .ma-readonly :global(svg) {
    flex-shrink: 0;
    margin-top: 0.12rem;
  }
  .ma-facts {
    margin: 0 0 0.9rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
  }
  .ma-facts div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.55rem 0.8rem;
    font-size: 0.86rem;
  }
  .ma-facts div + div {
    border-top: 1px solid var(--line);
  }
  .ma-facts dt {
    color: var(--ink-muted);
    flex-shrink: 0;
  }
  .ma-facts dd {
    margin: 0;
    color: var(--ink);
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .ma-hint {
    font-size: 0.84rem;
    color: var(--ink-muted);
  }
  .ma-warning {
    font-size: 0.84rem;
    padding: 0.6rem 0.75rem;
    border-radius: 8px;
    background: var(--warn-bg);
    border: 1px solid var(--warn-line);
    color: var(--warn-text);
  }
  .ma-actions {
    display: flex;
    gap: 0.6rem;
    margin-top: 1.25rem;
  }
  .ma-actions button {
    flex: 1;
    padding: 0.8rem 1rem;
    border-radius: 8px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ma-actions button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .ma-primary {
    border: none;
    background: var(--brand);
    color: #fff;
  }
  .ma-secondary {
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink);
  }
</style>
