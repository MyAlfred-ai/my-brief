<script>
  /**
   * Administration → Après la réunion → Serveur MCP : ouvrir aux assistants IA (MIA,
   * Claude, ChatGPT…) la lecture des réunions de chacun, décider de ce qu'ils
   * lisent, et voir — ou couper — les jetons en service.
   *
   * Même anatomie que l'onglet MyBrain : des cartes, une barre collante, un
   * seul « Enregistrer » pour les réglages ; la révocation d'un jeton, elle,
   * est un geste immédiat (avec confirmation), pas un réglage en attente.
   *
   * L'administrateur ne crée pas de jeton pour autrui : un jeton lit les
   * réunions de son AUTEUR (services/api/lib/mcp/tokens.js). La liste des
   * outils vient du serveur, calculée avec les réglages enregistrés : l'écran
   * montre ce que voit vraiment un assistant.
   */
  import { onMount } from 'svelte';
  import IconServer from '~icons/solar/server-square-linear';
  import IconEye from '~icons/solar/eye-linear';
  import IconClock from '~icons/solar/clock-circle-linear';
  import IconKey from '~icons/solar/key-minimalistic-linear';
  import IconCheck from '~icons/solar/check-circle-linear';
  import SettingsCard from '../ui/SettingsCard.svelte';
  import StatusBadge from '../ui/StatusBadge.svelte';
  import ToggleSwitch from '../ui/ToggleSwitch.svelte';
  import {
    fetchMcpAdminSettings,
    saveMcpAdminSettings,
    deleteMcpTokenAsAdmin,
    mcpEndpoint,
  } from '../../services/mcpApi.js';
  import { uiText, currentLanguageStore } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';

  const LIFETIMES = [30, 90, 180, 365, 0];
  const endpoint = mcpEndpoint();

  let settings = {
    enabled: false,
    transcripts: true,
    summaries: true,
    tokenLifetimeDays: 90,
    updatedBy: null,
  };
  let tools = [];
  let tokens = [];
  let enabled = false;
  let transcripts = true;
  let summaries = true;
  let tokenLifetimeDays = 90;
  let loading = true;
  let saveState = 'idle'; // 'idle' | 'saving' | 'saved'
  let errorMessage = '';
  let notice = '';
  let revoking = '';
  let copied = false;

  $: texts = $uiText.adminMcp;
  $: userTexts = $uiText.adminUsers;
  $: locale = $currentLanguageStore === 'en' ? 'en-GB' : 'fr-FR';
  // Déclarations réactives, dépendances en vue (cf. CLAUDE.md, réactivité).
  $: dirty =
    enabled !== settings.enabled ||
    transcripts !== settings.transcripts ||
    summaries !== settings.summaries ||
    tokenLifetimeDays !== settings.tokenLifetimeDays;
  $: canSave = dirty && saveState !== 'saving';
  $: rows = tokens.map((token) => toRow(token, texts, locale));
  $: toolLabels = tools.map((tool) => texts.toolNames[tool.name] || tool.name);

  onMount(load);

  function adopt(data) {
    settings = data.settings;
    tools = Array.isArray(data.tools) ? data.tools : [];
    tokens = Array.isArray(data.tokens) ? data.tokens : [];
    enabled = settings.enabled;
    transcripts = settings.transcripts;
    summaries = settings.summaries;
    tokenLifetimeDays = settings.tokenLifetimeDays;
  }

  function messageFor(data) {
    return texts.errors[data?.error] || userTexts.errors[data?.error] || userTexts.errors.unknown;
  }

  async function load() {
    loading = true;
    const res = await fetchMcpAdminSettings();
    loading = false;
    if (!res.ok) {
      errorMessage = messageFor(res.data);
      return;
    }
    adopt(res.data);
  }

  function formatDate(value, loc) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function toRow(token, t, loc) {
    const expired = !!token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now();
    const created = fill(t.createdOn, { date: formatDate(token.createdAt, loc) });
    const expiry = token.expiresAt
      ? fill(t.expiresOn, { date: formatDate(token.expiresAt, loc) })
      : t.neverExpires;
    const used = token.lastUsedAt
      ? token.lastClient
        ? fill(t.lastUsedBy, { date: formatDate(token.lastUsedAt, loc), client: token.lastClient })
        : fill(t.lastUsed, { date: formatDate(token.lastUsedAt, loc) })
      : t.neverUsed;
    const oauth = token.kind === 'oauth';
    const via = oauth ? fill(t.oauthVia, { host: token.redirectHost || '' }) : '';
    return { ...token, oauth, via, expired, meta: `${created} — ${expiry} · ${used}` };
  }

  async function save() {
    saveState = 'saving';
    errorMessage = '';
    notice = '';
    // Seuls les champs modifiés partent : absent = inchangé côté serveur.
    const patch = {};
    if (enabled !== settings.enabled) patch.enabled = enabled;
    if (transcripts !== settings.transcripts) patch.transcripts = transcripts;
    if (summaries !== settings.summaries) patch.summaries = summaries;
    if (tokenLifetimeDays !== settings.tokenLifetimeDays) {
      patch.tokenLifetimeDays = tokenLifetimeDays;
    }
    const res = await saveMcpAdminSettings(patch);
    if (!res.ok) {
      saveState = 'idle';
      errorMessage = messageFor(res.data);
      return;
    }
    adopt(res.data);
    saveState = 'saved';
    setTimeout(() => {
      if (saveState === 'saved') saveState = 'idle';
    }, 2500);
  }

  function discard() {
    enabled = settings.enabled;
    transcripts = settings.transcripts;
    summaries = settings.summaries;
    tokenLifetimeDays = settings.tokenLifetimeDays;
    errorMessage = '';
  }

  async function revoke(row) {
    const question = row.oauth ? texts.revokeConfirmOAuth : texts.revokeConfirm;
    if (!confirm(fill(question, { name: row.name, email: row.email }))) return;
    revoking = row.id;
    errorMessage = '';
    notice = '';
    const res = await deleteMcpTokenAsAdmin(row.id);
    revoking = '';
    if (!res.ok) {
      errorMessage = messageFor(res.data);
      // Relire la liste seule : un rechargement complet effacerait l'édition.
      const fresh = await fetchMcpAdminSettings();
      if (fresh.ok && Array.isArray(fresh.data.tokens)) tokens = fresh.data.tokens;
      return;
    }
    // Les réglages en cours d'édition ne bougent pas : seule la liste suit.
    tokens = Array.isArray(res.data.tokens) ? res.data.tokens : [];
    notice = texts.revoked;
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpoint);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch (_) {
      // Presse-papiers refusé : l'adresse reste sélectionnable à la main.
    }
  }
</script>

<div class="mt-wrap">
  {#if loading}
    <div class="mt-skeleton" aria-hidden="true"></div>
  {:else}
    {#if errorMessage}
      <div class="mt-error" role="alert">{errorMessage}</div>
    {/if}

    <p class="mt-intro">{texts.intro}</p>

    <!-- ── Service ── -->
    <SettingsCard
      title={texts.serviceTitle}
      hint={texts.serviceHint}
      icon={IconServer}
      on={enabled}
    >
      <StatusBadge
        slot="badge"
        tone={settings.enabled ? 'ok' : 'neutral'}
        text={settings.enabled ? texts.statusOn : texts.statusOff}
      />
      <div class="mt-row">
        <span class="mt-row-label">{texts.enabledLabel}</span>
        <ToggleSwitch id="mt-enabled" bind:checked={enabled} label={texts.enabledLabel} />
      </div>
      <div class="mt-field">
        <span class="mt-label">{texts.endpointLabel}</span>
        <div class="mt-copyline">
          <code class="mt-code">{endpoint}</code>
          <button type="button" class="mt-ghost" on:click={copyEndpoint}>
            {copied ? texts.copied : texts.copy}
          </button>
        </div>
        <p class="mt-hint">{texts.endpointHelp}</p>
      </div>
      {#if settings.updatedBy}
        <p class="mt-meta">{texts.updatedBy} {settings.updatedBy}</p>
      {/if}
    </SettingsCard>

    <!-- ── Ce qui est lisible ── -->
    <SettingsCard title={texts.exposureTitle} hint={texts.exposureHint} icon={IconEye}>
      <div class="mt-row">
        <span class="mt-row-text">
          <span class="mt-row-label">{texts.summariesLabel}</span>
          <span class="mt-hint">{texts.summariesHint}</span>
        </span>
        <ToggleSwitch id="mt-summaries" bind:checked={summaries} label={texts.summariesLabel} />
      </div>
      <div class="mt-row">
        <span class="mt-row-text">
          <span class="mt-row-label">{texts.transcriptsLabel}</span>
          <span class="mt-hint">{texts.transcriptsHint}</span>
        </span>
        <ToggleSwitch
          id="mt-transcripts"
          bind:checked={transcripts}
          label={texts.transcriptsLabel}
        />
      </div>
      {#if toolLabels.length}
        <p class="mt-hint">{texts.toolsLabel} {toolLabels.join(', ')}.</p>
      {/if}
    </SettingsCard>

    <!-- ── Durée de vie ── -->
    <SettingsCard title={texts.lifetimeTitle} hint={texts.lifetimeHint} icon={IconClock}>
      <label class="mt-label" for="mt-lifetime">{texts.lifetimeLabel}</label>
      <select id="mt-lifetime" class="mt-select" bind:value={tokenLifetimeDays}>
        {#each LIFETIMES as days (days)}
          <option value={days}>{texts.lifetimes[days]}</option>
        {/each}
      </select>
    </SettingsCard>

    <!-- ── Jetons en service ── -->
    <SettingsCard
      title={texts.tokensTitle}
      hint={texts.tokensHint}
      icon={IconKey}
      on={rows.length > 0}
    >
      {#if notice}
        <p class="mt-ok" role="status">
          <IconCheck width="15" height="15" aria-hidden="true" />
          {notice}
        </p>
      {/if}
      {#if rows.length === 0}
        <p class="mt-hint">{texts.tokensEmpty}</p>
      {:else}
        <ul class="mt-tokens">
          {#each rows as row (row.id)}
            <li class="mt-token">
              <div class="mt-token-main">
                <span class="mt-token-name">{row.name}</span>
                <span class="mt-token-owner">{row.email}</span>
                {#if row.oauth}
                  <StatusBadge tone="neutral" text={texts.oauthBadge} />
                {:else}
                  <code class="mt-preview">{row.preview}</code>
                {/if}
                {#if row.expired}<StatusBadge tone="warn" text={texts.expired} />{/if}
              </div>
              {#if row.oauth}<p class="mt-token-meta">{row.via}</p>{/if}
              <p class="mt-token-meta">{row.meta}</p>
              <button
                type="button"
                class="mt-ghost mt-revoke"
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

    <!-- Barre collante : même anatomie que les autres onglets. -->
    <div class="mt-actions">
      {#if dirty}
        <span class="mt-unsaved">{texts.unsavedHint}</span>
        <button type="button" class="mt-ghost" on:click={discard} disabled={saveState === 'saving'}>
          {texts.discardChanges}
        </button>
      {:else if saveState === 'saved'}
        <span class="mt-ok"
          ><IconCheck width="15" height="15" aria-hidden="true" /> {texts.saved}</span
        >
      {/if}
      <button type="button" class="mt-save" on:click={save} disabled={!canSave}>
        {saveState === 'saving' ? userTexts.saving : userTexts.save}
      </button>
    </div>
  {/if}
</div>

<style>
  .mt-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .mt-intro {
    margin: 0;
    font-size: 0.88rem;
    color: var(--ink-muted);
    line-height: 1.5;
  }
  .mt-error {
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    background: var(--danger-bg);
    color: var(--danger-text);
    font-size: 0.9rem;
  }
  .mt-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.9rem;
  }
  .mt-row-text {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }
  .mt-row-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--ink);
  }
  .mt-field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .mt-label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .mt-hint {
    margin: 0;
    font-size: 0.8rem;
    color: var(--ink-faint);
    line-height: 1.45;
  }
  .mt-meta {
    margin: 0;
    font-size: 0.78rem;
    color: var(--ink-faint);
  }
  .mt-copyline {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .mt-code,
  .mt-preview {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.8rem;
    border-radius: 6px;
  }
  .mt-code {
    flex: 1;
    min-width: 0;
    padding: 0.5rem 0.65rem;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .mt-select {
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 0.9rem;
    background: #fff;
    color: #1a1a1a;
    max-width: 16rem;
  }
  .mt-tokens {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .mt-token {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 0.75rem;
    row-gap: 0.15rem;
    padding: 0.65rem 0;
    border-top: 1px solid var(--line);
  }
  .mt-token:first-child {
    border-top: none;
    padding-top: 0;
  }
  .mt-token-main {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    min-width: 0;
  }
  .mt-token-name {
    font-weight: 600;
    font-size: 0.9rem;
    color: var(--ink);
  }
  .mt-token-owner {
    font-size: 0.84rem;
    color: var(--ink-soft);
    overflow-wrap: anywhere;
  }
  .mt-preview {
    color: var(--ink-faint);
  }
  .mt-token-meta {
    grid-column: 1;
    margin: 0;
    font-size: 0.78rem;
    color: var(--ink-faint);
  }
  .mt-revoke {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
  }
  .mt-ok {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    margin: 0;
    color: var(--success-text);
    font-size: 0.85rem;
    font-weight: 500;
  }
  .mt-skeleton {
    height: 220px;
    border-radius: 10px;
    background: var(--surface);
  }
  .mt-actions {
    position: sticky;
    bottom: -22px;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.6rem;
    border-top: 1px solid var(--line);
    margin: 0 -22px -22px;
    padding: 0.85rem 22px 22px;
    background: #fff;
  }
  .mt-unsaved {
    font-size: 0.82rem;
    color: var(--ink-muted);
  }
  .mt-ghost {
    flex: none;
    padding: 0.5rem 0.85rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #fff;
    color: var(--ink-soft);
    cursor: pointer;
    font-family: inherit;
    font-size: 0.86rem;
  }
  .mt-ghost:hover:not(:disabled) {
    background: var(--surface);
  }
  .mt-ghost:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .mt-save {
    padding: 0.6rem 1.3rem;
    border: none;
    border-radius: 8px;
    background: var(--brand);
    color: #fff;
    font-weight: 600;
    font-family: inherit;
    font-size: 0.92rem;
    cursor: pointer;
    box-shadow: 0 2px 8px -2px rgb(var(--brand-rgb) / 0.45);
  }
  .mt-save:hover:not(:disabled) {
    background: var(--brand-strong);
  }
  .mt-save:disabled {
    opacity: 0.5;
    cursor: default;
    box-shadow: none;
  }
  @media (max-width: 640px) {
    .mt-copyline {
      flex-direction: column;
      align-items: stretch;
    }
    .mt-actions {
      justify-content: stretch;
      bottom: -14px;
      margin: 0 -16px -14px;
      padding: 0.85rem 16px 14px;
    }
    .mt-actions button {
      flex: 1 1 auto;
    }
  }
</style>
