<script>
  /**
   * Section « Accès MCP » de « Réglages » : les accès qu'une personne donne à
   * ses assistants IA (MIA, Claude, ChatGPT…) pour qu'ils lisent SES réunions —
   * jetons créés ici, et assistants autorisés par OAuth
   * (components/mcp/McpAuthorizePage.svelte), dans une seule liste.
   *
   * Le jeton n'est montré qu'une fois, juste après sa création, dans une carte
   * qu'on ferme soi-même (« J'ai copié le jeton ») : un toast disparaîtrait
   * avant qu'on ait fini de le coller ailleurs. Il ne vit que dans une
   * variable locale — jamais dans le store, qui survit au panneau.
   *
   * La section n'apparaît dans la colonne que si l'administration a ouvert le
   * serveur (config/configSections.js). Fermé entre-temps, l'écran le dit et
   * laisse révoquer : un jeton qu'on ne veut plus doit pouvoir partir même
   * quand le service est coupé.
   */
  import { onMount, tick } from 'svelte';
  import IconKey from '~icons/solar/key-minimalistic-linear';
  import IconLink from '~icons/solar/link-minimalistic-2-linear';
  import IconEye from '~icons/solar/eye-linear';
  import IconCheck from '~icons/solar/check-circle-linear';
  import SettingsCard from '../ui/SettingsCard.svelte';
  import StatusBadge from '../ui/StatusBadge.svelte';
  import { mcp, refreshMcp, createToken, revokeToken } from '../../stores/mcp.js';
  import { mcpEndpoint } from '../../services/mcpApi.js';
  import { uiText, currentLanguageStore } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';

  let loading = true;
  let errorMessage = '';
  let name = '';
  let creating = false;
  /** Jeton en clair de la dernière création — affiché une fois, puis oublié. */
  let fresh = null;
  /** @type {HTMLElement|null} */
  let freshCard = null;
  let revoking = '';
  let copied = '';

  const endpoint = mcpEndpoint();

  $: texts = $uiText.configMcp;
  $: locale = $currentLanguageStore === 'en' ? 'en-GB' : 'fr-FR';
  // La limite ne porte que sur les jetons personnels : un assistant relié
  // par OAuth n'en consomme pas (services/api/lib/mcp/tokens.js).
  $: personalCount = $mcp.tokens.filter((token) => token.kind !== 'oauth').length;
  $: atLimit = personalCount >= $mcp.max;
  $: canCreate = $mcp.enabled && !atLimit && !creating;
  $: lifetime =
    $mcp.tokenLifetimeDays > 0
      ? fill(texts.lifetimeDays, { days: $mcp.tokenLifetimeDays })
      : texts.lifetimeNone;
  $: claudeCommand = `claude mcp add --transport http mybrief ${endpoint} --header "Authorization: Bearer ${fresh?.token || texts.tokenPlaceholder}"`;
  // Lignes composées ICI, dépendances en vue (cf. CLAUDE.md, réactivité).
  $: rows = $mcp.tokens.map((token) => toRow(token, texts, locale));
  $: exposed = [
    texts.exposedAlways,
    ...($mcp.summaries ? [texts.exposedSummaries] : []),
    ...($mcp.transcripts ? [texts.exposedTranscripts] : []),
  ];

  onMount(async () => {
    const res = await refreshMcp();
    loading = false;
    if (!res.ok) errorMessage = messageFor(res.error);
  });

  function messageFor(slug) {
    return texts.errors[slug] || texts.errors.unknown;
  }

  function formatDate(value, loc) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function toRow(token, t, loc) {
    const expired = !!token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now();
    const oauth = token.kind === 'oauth';
    const created = fill(t.createdOn, { date: formatDate(token.createdAt, loc) });
    const expiry = token.expiresAt
      ? fill(t.expiresOn, { date: formatDate(token.expiresAt, loc) })
      : t.neverExpires;
    const used = token.lastUsedAt
      ? token.lastClient
        ? fill(t.lastUsedBy, { date: formatDate(token.lastUsedAt, loc), client: token.lastClient })
        : fill(t.lastUsed, { date: formatDate(token.lastUsedAt, loc) })
      : t.neverUsed;
    const via = oauth ? fill(t.oauthVia, { host: token.redirectHost || '' }) : '';
    return { ...token, oauth, via, expired, meta: `${created} — ${expiry}`, used };
  }

  async function copy(value, key) {
    try {
      await navigator.clipboard.writeText(value);
      copied = key;
      setTimeout(() => {
        if (copied === key) copied = '';
      }, 2000);
    } catch (_) {
      // Presse-papiers refusé : le texte reste sélectionnable à la main.
    }
  }

  async function create() {
    if (!canCreate) return;
    creating = true;
    errorMessage = '';
    const res = await createToken(name.trim());
    creating = false;
    if (!res.ok) {
      errorMessage = messageFor(res.error);
      return;
    }
    fresh = { token: res.token, name: res.item.name };
    name = '';
    // La carte du jeton s'ouvre en haut de la page : au téléphone, le bouton
    // « Créer » est un écran plus bas, et l'on ne voyait pas qu'un jeton
    // venait d'être créé. Focus : un lecteur d'écran l'annonce.
    await tick();
    freshCard?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    freshCard?.focus?.({ preventScroll: true });
  }

  async function revoke(row) {
    const question = row.oauth ? texts.revokeConfirmOAuth : texts.revokeConfirm;
    if (!confirm(fill(question, { name: row.name }))) return;
    revoking = row.id;
    errorMessage = '';
    const res = await revokeToken(row.id);
    revoking = '';
    if (!res.ok) errorMessage = messageFor(res.error);
  }
</script>

<div class="mcp-wrap">
  {#if loading && !$mcp.loaded}
    <div class="mcp-skeleton" aria-hidden="true"></div>
  {:else}
    {#if errorMessage}
      <div class="mcp-error" role="alert">{errorMessage}</div>
    {/if}

    <p class="mcp-intro">{texts.intro}</p>

    {#if !$mcp.enabled}
      <p class="mcp-note mcp-note-warn">{texts.disabled}</p>
    {/if}

    {#if fresh}
      <!-- Le jeton en clair : une fois, ici, jusqu'à ce qu'on ferme la carte. -->
      <section class="mcp-fresh" aria-live="polite" tabindex="-1" bind:this={freshCard}>
        <h4>{texts.newTokenTitle} — {fresh.name}</h4>
        <p>{texts.newTokenHint}</p>
        <div class="mcp-copyline">
          <code class="mcp-secret" data-testid="mcp-fresh-token">{fresh.token}</code>
          <button type="button" class="mcp-ghost" on:click={() => copy(fresh.token, 'token')}>
            {copied === 'token' ? texts.copied : texts.copy}
          </button>
        </div>
        <div class="mcp-card-actions">
          <button type="button" class="mcp-primary" on:click={() => (fresh = null)}>
            <IconCheck width="15" height="15" aria-hidden="true" />
            {texts.newTokenDone}
          </button>
        </div>
      </section>
    {/if}

    {#if $mcp.enabled}
      <SettingsCard title={texts.endpointTitle} hint={texts.endpointHint} icon={IconLink}>
        <div class="mcp-copyline">
          <code class="mcp-code">{endpoint}</code>
          <button type="button" class="mcp-ghost" on:click={() => copy(endpoint, 'endpoint')}>
            {copied === 'endpoint' ? texts.copied : texts.copy}
          </button>
        </div>
        <div class="mcp-howto">
          <strong>{texts.howToTitle}</strong>
          <p>{texts.howToOAuth}</p>
          <p>{texts.howToGeneric}</p>
          <p>{texts.howToClaude}</p>
          <div class="mcp-copyline">
            <code class="mcp-code mcp-command">{claudeCommand}</code>
            <button type="button" class="mcp-ghost" on:click={() => copy(claudeCommand, 'command')}>
              {copied === 'command' ? texts.copied : texts.copy}
            </button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title={texts.createTitle} hint={texts.createHint} icon={IconKey}>
        <form class="mcp-create" on:submit|preventDefault={create}>
          <label class="mcp-label" for="mcp-name">{texts.nameLabel}</label>
          <div class="mcp-create-row">
            <input
              id="mcp-name"
              class="mcp-input"
              type="text"
              maxlength="60"
              autocomplete="off"
              placeholder={texts.namePlaceholder}
              bind:value={name}
              disabled={atLimit}
            />
            <button type="submit" class="mcp-primary" disabled={!canCreate}>
              {creating ? texts.creating : texts.create}
            </button>
          </div>
          <p class="mcp-hint">{lifetime}</p>
          {#if atLimit}
            <p class="mcp-note mcp-note-warn">{fill(texts.limitReached, { max: $mcp.max })}</p>
          {/if}
        </form>
      </SettingsCard>
    {/if}

    <SettingsCard title={texts.tokensTitle} icon={IconKey} on={rows.length > 0}>
      {#if rows.length === 0}
        <p class="mcp-hint">{texts.tokensEmpty}</p>
      {:else}
        <ul class="mcp-tokens">
          {#each rows as row (row.id)}
            <li class="mcp-token">
              <div class="mcp-token-main">
                <span class="mcp-token-name">{row.name}</span>
                {#if row.oauth}
                  <StatusBadge tone="neutral" text={texts.oauthBadge} />
                {:else}
                  <code class="mcp-preview">{row.preview}</code>
                {/if}
                {#if row.expired}<StatusBadge tone="warn" text={texts.expired} />{/if}
              </div>
              {#if row.oauth}<p class="mcp-token-meta">{row.via}</p>{/if}
              <p class="mcp-token-meta">{row.meta}</p>
              <p class="mcp-token-meta">{row.used}</p>
              <button
                type="button"
                class="mcp-ghost mcp-revoke"
                on:click={() => revoke(row)}
                disabled={revoking === row.id}
              >
                {texts.revoke}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </SettingsCard>

    {#if $mcp.enabled}
      <SettingsCard title={texts.exposedTitle} icon={IconEye}>
        <ul class="mcp-list">
          {#each exposed as item (item)}
            <li>{item}</li>
          {/each}
        </ul>
        <p class="mcp-hint">{texts.exposedNever}</p>
      </SettingsCard>
    {/if}
  {/if}
</div>

<style>
  .mcp-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .mcp-intro {
    margin: 0;
    font-size: 0.88rem;
    color: var(--ink-muted);
    line-height: 1.5;
  }
  .mcp-error {
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    background: var(--danger-bg);
    color: var(--danger-text);
    font-size: 0.9rem;
  }
  .mcp-note {
    margin: 0;
    padding: 0.6rem 0.75rem;
    border-radius: 8px;
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .mcp-note-warn {
    background: var(--warn-bg);
    border: 1px solid var(--warn-line);
    color: var(--warn-text);
  }
  .mcp-hint {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ink-faint);
    line-height: 1.45;
  }
  .mcp-label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .mcp-copyline {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .mcp-code,
  .mcp-secret,
  .mcp-preview {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.8rem;
    border-radius: 6px;
  }
  .mcp-code,
  .mcp-secret {
    flex: 1;
    min-width: 0;
    padding: 0.5rem 0.65rem;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .mcp-command {
    font-size: 0.74rem;
  }
  .mcp-howto {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.84rem;
    color: var(--ink-soft);
    line-height: 1.5;
  }
  .mcp-howto p {
    margin: 0;
  }
  .mcp-fresh {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 1rem 1.1rem;
    border-radius: 10px;
    background: var(--success-bg);
    border: 1px solid var(--success-line);
    color: var(--success-text);
  }
  .mcp-fresh:focus {
    outline: none;
  }
  .mcp-fresh h4 {
    margin: 0;
    font-size: 0.95rem;
  }
  .mcp-fresh p {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .mcp-create {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .mcp-create-row {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .mcp-input {
    flex: 1 1 14rem;
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 0.9rem;
    background: #fff;
    color: #1a1a1a;
    min-width: 0;
  }
  .mcp-input:focus {
    outline: none;
    border-color: var(--brand);
    box-shadow: 0 0 0 3px rgb(var(--brand-rgb) / 0.15);
  }
  .mcp-tokens {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .mcp-token {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 0.75rem;
    row-gap: 0.15rem;
    padding: 0.65rem 0;
    border-top: 1px solid var(--line);
  }
  .mcp-token:first-child {
    border-top: none;
    padding-top: 0;
  }
  .mcp-token-main {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    min-width: 0;
  }
  .mcp-token-name {
    font-weight: 600;
    font-size: 0.9rem;
    color: var(--ink);
  }
  .mcp-preview {
    color: var(--ink-faint);
  }
  .mcp-token-meta {
    grid-column: 1;
    margin: 0;
    font-size: 0.78rem;
    color: var(--ink-faint);
  }
  .mcp-revoke {
    grid-column: 2;
    grid-row: 1 / span 3;
    align-self: center;
  }
  .mcp-list {
    margin: 0;
    padding-left: 1.2rem;
    font-size: 0.86rem;
    color: var(--ink-soft);
    line-height: 1.6;
  }
  .mcp-card-actions {
    display: flex;
    justify-content: flex-end;
  }
  .mcp-ghost {
    flex: none;
    padding: 0.45rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #fff;
    color: var(--ink-soft);
    cursor: pointer;
    font-family: inherit;
    font-size: 0.84rem;
  }
  .mcp-ghost:hover:not(:disabled) {
    background: var(--surface);
  }
  .mcp-ghost:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .mcp-primary {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.55rem 1.1rem;
    border: none;
    border-radius: 8px;
    background: var(--brand);
    color: #fff;
    font-weight: 600;
    font-family: inherit;
    font-size: 0.88rem;
    cursor: pointer;
  }
  .mcp-primary:hover:not(:disabled) {
    background: var(--brand-strong);
  }
  .mcp-primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .mcp-skeleton {
    height: 220px;
    border-radius: 10px;
    background: var(--surface);
  }
  @media (max-width: 640px) {
    .mcp-copyline {
      flex-direction: column;
      align-items: stretch;
    }
  }
</style>
