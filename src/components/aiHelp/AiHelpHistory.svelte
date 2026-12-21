<script>
  /**
   * La relecture de l'Aide IA d'une réunion TERMINÉE — tout ce qu'elle a dit :
   * ses réponses, ses idées, ses alertes, ses rappels.
   *
   * Demande de l'équipe produit (2026-11-27), pour juger les propositions après la
   * réunion, avec une exigence : « que cela soit simple », l'écran porte déjà
   * beaucoup. D'où une LECTURE et rien d'autre : le fil de la conversation de
   * la réunion (AiHelpMessage, la même silhouette), dans l'ordre, chacun à son
   * heure. Ni champ, ni réglage, ni filtre — une intervention écartée pendant
   * la réunion le dit en marge, les autres ne disent rien.
   *
   * Elle s'ouvre comme pendant la réunion (2026-12-16) : par le bouton
   * d'Alfred de l'en-tête, dans la zone de droite (MeetingDrawer), sous le
   * même en-tête que sa conversation — l'orbe, son prénom, une ligne qui dit
   * ce qu'on regarde. C'était un onglet de la barre des documents : la même
   * chose à deux endroits selon que la réunion tournait ou non. Au téléphone,
   * une feuille (MobileAiHelpFab), qui a déjà son titre : `head` faux.
   *
   * Elle n'existe que si la réunion a eu au moins une intervention : une
   * réunion sans Aide IA garde l'écran d'avant.
   */
  import { currentLanguageStore, uiText } from '../../store.js';
  import { fill } from '../../utils/i18nFormat.js';
  import { aiHelp, aiHelpEnded, aiHelpHistoryItems } from '../../stores/aiHelp.js';
  import AiHelpMessage from './AiHelpMessage.svelte';
  import AiIcon from './AiIcon.svelte';
  import AiOrb from './AiOrb.svelte';

  /** La réunion affichée : un élément de `historyItems`. */
  export let meeting = null;
  /** L'en-tête (orbe, prénom, ce qu'on regarde) ; faux quand l'hôte a le sien. */
  export let head = true;
  /** Replier la zone ; `null` : pas de bouton. */
  export let onFold = null;

  const LOCALES = { fr: 'fr-FR', en: 'en-GB' };

  $: T = $uiText.aiHelp;
  $: name = $aiHelp.wakeWord || T.name;
  $: items = aiHelpHistoryItems(meeting, $aiHelpEnded);
  $: clock = new Intl.DateTimeFormat(LOCALES[$currentLanguageStore] || LOCALES.fr, {
    hour: '2-digit',
    minute: '2-digit',
  });

  /** « 10:45 », puis « · écartée » si on l'a écartée pendant la réunion. */
  function metaOf(item, format, texts) {
    const at = Date.parse(item.at);
    const time = Number.isFinite(at) ? format.format(new Date(at)) : '';
    const note = item.state === 'dismissed' ? texts.dismissed : '';
    return [time, note].filter(Boolean).join(' · ');
  }
</script>

<section class="aih" aria-label={fill(T.history.label, { name })}>
  {#if head}
    <header class="aih-head">
      <AiOrb state="listen" size={36} />
      <span class="aih-id">
        <span class="aih-title">{name}</span>
        <span class="aih-status">{T.history.status}</span>
      </span>
      {#if onFold}
        <button type="button" class="aih-fold" aria-label={T.fold} title={T.fold} on:click={onFold}>
          <AiIcon name="fold" size={19} strokeWidth={2} />
        </button>
      {/if}
    </header>
  {/if}
  <div class="aih-thread">
    {#each items as item (item.id)}
      <AiHelpMessage
        {item}
        {name}
        myBrainUrl={$aiHelp.myBrainUrl}
        meta={metaOf(item, clock, T.history)}
      />
    {/each}
  </div>
</section>

<style>
  .aih {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    font-family: 'Lexend', sans-serif;
    text-align: left;
  }
  /* La même tête que son panneau pendant la réunion (AiHelpDesk). */
  .aih-head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .aih-id {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .aih-title {
    font-size: 15.5px;
    font-weight: 600;
    line-height: 1.2;
    color: var(--ai-ink);
  }
  .aih-status {
    font-size: 12px;
    line-height: 1.3;
    color: var(--mb-text-secondary);
    text-wrap: balance;
  }
  .aih-fold {
    width: 40px;
    height: 40px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--mb-text-secondary);
    cursor: pointer;
    transition: background 0.15s;
  }
  .aih-fold:hover {
    background: var(--ai-soft);
  }
  .aih-fold:focus-visible {
    outline: 2px solid var(--ai);
    outline-offset: 2px;
  }
  /* Le fil : lui seul défile. */
  .aih-thread {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 2px 8px;
    scrollbar-width: thin;
    scrollbar-color: rgb(var(--ai-rgb) / 0.25) transparent;
  }
</style>
