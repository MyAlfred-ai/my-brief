<script>
  /**
   * « Mon contexte » — ce que l'IA lit avant d'écrire, sur UNE page : le
   * contexte de l'organisation, celui du compte, ceux des tags.
   *
   * Les trois textes existaient déjà, à trois endroits : celui de
   * l'organisation dans l'Administration (invisible pour qui n'est pas
   * administrateur), celui du compte sous « Préférences IA », ceux des tags
   * dans leurs fiches. Personne ne voyait d'un coup d'œil ce qui partait avec
   * un compte rendu — ni qu'un tag pouvait porter le sien.
   *
   * Seul « Moi » se modifie ici. L'organisation est MONTRÉE, jamais éditée :
   * elle se règle dans l'Administration, et le dire évite de chercher un
   * bouton qui n'existe pas. Un tag s'ouvre dans sa fiche (le panneau latéral
   * de stores/tagQuickEdit.js), le curseur dans son contexte : la fiche porte
   * déjà le compteur, la borne et l'enregistrement.
   */
  import IconBuilding from '~icons/solar/buildings-2-linear';
  import IconUserId from '~icons/solar/user-id-linear';
  import IconTag from '~icons/solar/tag-linear';
  import IconCheck from '~icons/solar/check-circle-linear';
  import IconWarn from '~icons/solar/danger-triangle-linear';
  import IconSave from '~icons/solar/diskette-linear';
  import IconLock from '~icons/solar/lock-keyhole-minimalistic-linear';
  import SettingsCard from '../ui/SettingsCard.svelte';
  import TagChip from '../TagChip.svelte';
  import { orgContext } from '../../stores/orgContext.js';
  import { tags } from '../../stores/tags.js';
  import { openTagFiche } from '../../stores/tagQuickEdit.js';
  import { selectPanelSection } from '../../stores/panels.js';
  import { fill } from '../../utils/i18nFormat.js';

  /** `uiText.config`. */
  export let texts;
  export let userContext = '';
  /** Enregistre le contexte du compte ; doit renvoyer true/false. */
  export let onSaveContext = async (_text) => true;

  const CONTEXT_MAX = 4000;

  let contextText = userContext || '';
  let saveState = 'idle'; // idle | saving | saved | error

  $: organization = String($orgContext || '').trim();
  // Dérivé déclaré : la liste suit le store, y compris après l'enregistrement
  // d'un contexte dans la fiche ouverte à côté.
  $: tagRows = $tags.map((tag) => ({
    tag,
    length: typeof tag.context === 'string' ? tag.context.trim().length : 0,
  }));

  async function handleSave() {
    saveState = 'saving';
    try {
      saveState = (await onSaveContext(contextText)) ? 'saved' : 'error';
    } catch (e) {
      console.warn('Sauvegarde contexte échouée:', e);
      saveState = 'error';
    }
    if (saveState === 'saved') {
      setTimeout(() => {
        if (saveState === 'saved') saveState = 'idle';
      }, 2500);
    }
  }
</script>

<div class="cx-body">
  <p class="cx-intro">{texts.contextPageIntro}</p>

  <SettingsCard title={texts.orgContextTitle} hint={texts.orgContextHint} icon={IconBuilding}>
    <span slot="badge" class="cx-lock">
      <IconLock width="13" height="13" aria-hidden="true" />
      {texts.orgContextLock}
    </span>
    {#if organization}
      <p class="cx-org">{organization}</p>
    {:else}
      <p class="cx-empty">{texts.orgContextEmpty}</p>
    {/if}
  </SettingsCard>

  <SettingsCard title={texts.contextMeTitle} hint={texts.contextIntro} icon={IconUserId} on>
    <div class="cx-field">
      <label class="cx-label" for="cx-context">{texts.contextSection}</label>
      <textarea
        id="cx-context"
        class="cx-textarea"
        rows="8"
        maxlength={CONTEXT_MAX}
        bind:value={contextText}
        placeholder={texts.contextPlaceholder}
      ></textarea>
      <p class="cx-hint">{contextText.length} / {CONTEXT_MAX}</p>
    </div>
    {#if saveState === 'error'}
      <p class="cx-warn" role="alert">
        <IconWarn width="15" height="15" aria-hidden="true" />
        {texts.error}
      </p>
    {/if}
    <div class="cx-actions">
      {#if saveState === 'saved'}
        <span class="cx-ok"
          ><IconCheck width="15" height="15" aria-hidden="true" /> {texts.saved}</span
        >
      {/if}
      <button type="button" class="cx-save" on:click={handleSave} disabled={saveState === 'saving'}>
        {#if saveState === 'saving'}{texts.saving}{:else}<IconSave
            width="15"
            height="15"
            aria-hidden="true"
          />
          {texts.save}{/if}
      </button>
    </div>
  </SettingsCard>

  <SettingsCard title={texts.tagContextsTitle} hint={texts.tagContextsHint} icon={IconTag}>
    {#if tagRows.length === 0}
      <p class="cx-empty">{texts.tagContextsEmpty}</p>
    {:else}
      <ul class="cx-tags">
        {#each tagRows as row (row.tag.id)}
          <li>
            <button
              type="button"
              class="cx-tag"
              on:click={() => openTagFiche(row.tag.id, 'context')}
            >
              <TagChip tag={row.tag} />
              <span class="cx-tag-state" class:cx-tag-none={!row.length}>
                {row.length ? fill(texts.tagContextSet, { n: row.length }) : texts.tagContextNone}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="cx-actions">
      <button type="button" class="cx-ghost" on:click={() => selectPanelSection('tags')}>
        {texts.tagContextsOpen}
      </button>
    </div>
  </SettingsCard>
</div>

<style>
  .cx-body {
    width: 100%;
    box-sizing: border-box;
    overflow-y: auto;
    padding: 18px 22px 22px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
  }
  .cx-intro {
    margin: 0;
    font-size: 0.88rem;
    color: var(--ink-muted);
    line-height: 1.5;
  }
  .cx-lock {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    margin-left: auto;
    padding: 0.2rem 0.55rem;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    font-size: 0.74rem;
    color: var(--ink-muted);
    background: var(--surface);
    white-space: nowrap;
  }
  .cx-org {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.55;
    color: var(--ink-soft);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .cx-empty {
    margin: 0;
    font-size: 0.85rem;
    color: var(--ink-muted);
  }
  .cx-field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .cx-label {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ink-soft);
  }
  .cx-textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 0.65rem 0.75rem;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 0.9rem;
    line-height: 1.5;
    resize: vertical;
  }
  .cx-textarea:focus {
    outline: none;
    border-color: var(--brand);
    box-shadow: 0 0 0 3px var(--brand-soft-15);
  }
  .cx-hint {
    margin: 0;
    font-size: 0.78rem;
    color: var(--ink-muted);
  }
  .cx-warn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.85rem;
    color: var(--danger-text);
  }
  .cx-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .cx-ok {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.82rem;
    color: var(--success-text);
  }
  .cx-save,
  .cx-ghost {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 38px;
    padding: 0 0.95rem;
    border-radius: 8px;
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }
  .cx-save {
    border: 1px solid var(--brand);
    background: var(--brand);
    color: #fff;
  }
  .cx-save:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .cx-ghost {
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--brand-text);
  }
  .cx-save:focus-visible,
  .cx-ghost:focus-visible,
  .cx-tag:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  .cx-tags {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .cx-tag {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.9rem;
    flex-wrap: wrap;
    width: 100%;
    min-height: 44px;
    box-sizing: border-box;
    padding: 0.35rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    .cx-tag:hover,
    .cx-ghost:hover {
      border-color: var(--brand);
    }
  }
  .cx-tag-state {
    font-size: 0.8rem;
    color: var(--ink-soft);
  }
  .cx-tag-none {
    color: var(--ink-muted);
  }
  @media (max-width: 640px) {
    .cx-body {
      padding: 14px 16px;
    }
  }
</style>
