<script>
  /**
   * Surcouche mobile de la réunion : l'accès aux notes et aux actions, et
   * pendant la réunion la barre de commandes du bas. Le tiroir Actions +
   * Notes de l'ordinateur (MeetingDrawer) n'existe pas sur mobile — ces
   * relais sont le seul accès.
   *
   * Deux visages, selon `live` (enregistrement ou pause) :
   *   - en réunion : la barre MobileMeetingBar (Notes · Actions · Pause ⇄
   *     Reprendre · Terminer) remplace le dock et les boutons flottants ;
   *     « Terminer » ouvre la feuille EndMeetingSheet, qui explique les trois
   *     fins et relaie le choix aux mêmes fonctions qu'appelle le dock
   *     (résumer, enregistrer sans résumé, supprimer) ;
   *   - hors réunion (réunion arrêtée ou archive ouverte) : des boutons
   *     flottants NOMMÉS au-dessus du dock, chacun dans sa teinte — « Notes »,
   *     « Actions » et, s'il est intervenu pendant la réunion, Alfred
   *     (MobileAiHelpFab), les trois commandes de la barre de réunion.
   *
   * L'état ouvert/fermé vit ici ; App ne fournit que les données et les
   * callbacks (dont `fabFlash`, allumé à chaque action détectée/affinée).
   * Fermer les notes sauve (onSaveNotes) : le blur du textarea ne survit pas
   * au démontage de la modale. La frappe, elle, part en base en différé
   * (onNotesInput), comme sur desktop. La feuille de fin se referme AVANT
   * l'action : la carte de génération ou la confirmation de suppression
   * s'ouvrent sous rien.
   *
   * C'est aussi par ici que l'Aide IA écrit une note quand on le lui demande
   * (« Alfred, note que… ») : ce composant est monté tant qu'une réunion est
   * ouverte, à l'ordinateur comme au téléphone, et il est LIÉ aux notes
   * d'App.svelte — qui est à son plafond et n'a pas à connaître l'Aide IA.
   * Pour la même raison, c'est lui qui monte le pont des gestes sur la réunion
   * (AiHelpMeetingBridge : pause, reprise, fin, compte rendu) et lui passe les
   * fonctions qu'il tient déjà pour la barre de réunion.
   */
  import { tick } from 'svelte';
  import { aiHelpNotes, takeAiHelpNotes } from '../stores/aiHelp.js';
  import AiHelpMeetingBridge from './aiHelp/AiHelpMeetingBridge.svelte';
  import MobileActionsModal from './MobileActionsModal.svelte';
  import MobileNotesModal from './MobileNotesModal.svelte';
  import MobileMeetingBar from './MobileMeetingBar.svelte';
  import MobileAiHelpFab from './MobileAiHelpFab.svelte';
  import EndMeetingSheet from './EndMeetingSheet.svelte';
  import IconNotes from '~icons/solar/notes-linear';
  import IconChecklist from '~icons/solar/checklist-minimalistic-linear';

  export let visibleActions;
  export let hiddenActions = [];
  export let texts;
  export let uiText;
  export let fabFlash = false;
  /** La réunion affichée (`historyItems`) : ce qu'Alfred y a dit se relit ici. */
  export let meeting = null;
  export let notes = '';
  export let removeAction;
  export let restoreAction = () => {};
  export let saveSessionData = () => {};
  export let addManualAction = () => {};
  export let onSaveNotes = () => {};
  export let onNotesInput = () => {};

  // ── Réunion en cours : la barre du bas ────────────────────────────────
  /** Enregistrement ou pause : la barre remplace les boutons flottants. */
  export let live = false;
  export let isPaused = false;
  export let analyser = null;
  /** La réunion est en base et sans résumé : « Enregistrer sans résumé » a un sens. */
  export let canSave = false;
  export let onPause = () => {};
  export let onResume = () => {};
  export let onOpenPicker = () => {};
  export let onSave = () => {};
  export let onRequestDelete = () => {};

  // ── Ce que l'Aide IA peut faire de la réunion (AiHelpMeetingBridge) ────
  /** Arrêter et rédiger le compte rendu, avec ou sans template nommé. */
  export let onSummarize = () => {};
  /** Les templates proposés, et celui d'App — lié : l'IA peut le retenir pour la fin. */
  export let templateOptions = [];
  export let currentTemplate = '';

  let showActionsModal = false;
  let showNotesModal = false;
  let showEndSheet = false;

  // Une note dictée à l'IA : ajoutée à la suite, sur sa ligne, puis sauvée
  // comme une frappe — après le rendu, quand App a reçu le nouveau texte.
  $: if ($aiHelpNotes.length) writeAiNotes();
  async function writeAiNotes() {
    const added = takeAiHelpNotes();
    if (!added.length) return;
    const before = String(notes || '').replace(/\s+$/, '');
    notes = [...(before ? [before] : []), ...added].join('\n');
    await tick();
    onNotesInput();
  }

  function closeNotesModal() {
    showNotesModal = false;
    onSaveNotes();
  }

  /** La feuille se referme d'abord : ce qui suit s'ouvre sous rien. */
  function endWith(action) {
    showEndSheet = false;
    action();
  }

  function handleEscape(e) {
    if (e.key !== 'Escape') return;
    if (showActionsModal) {
      e.preventDefault();
      e.stopPropagation();
      showActionsModal = false;
    }
    if (showNotesModal) {
      e.preventDefault();
      e.stopPropagation();
      closeNotesModal();
    }
  }
</script>

<svelte:window on:keydown={handleEscape} />

<AiHelpMeetingBridge
  {live}
  {isPaused}
  {onPause}
  {onResume}
  {onSave}
  {onSummarize}
  {templateOptions}
  bind:currentTemplate
/>

{#if live}
  <MobileMeetingBar
    {isPaused}
    {analyser}
    {fabFlash}
    actionsCount={visibleActions.length}
    hasNotes={!!notes.trim()}
    onNotes={() => (showNotesModal = true)}
    onActions={() => (showActionsModal = true)}
    {onPause}
    {onResume}
    onEnd={() => (showEndSheet = true)}
  />
{:else}
  <!-- Boutons flottants (mobile only, CSS), nommés — notes et actions ont
       chacune leur modale, accessibles avant la 1re action détectée. -->
  <div class="mobile-fab-row">
    <MobileAiHelpFab {meeting} />
    <button
      type="button"
      class="mobile-notes-fab"
      data-zone="notes"
      on:click={() => (showNotesModal = true)}
      aria-label={uiText.notes.title}
      title={uiText.notes.title}
    >
      <IconNotes width="20" height="20" aria-hidden="true" />
      <span class="mobile-fab-label">{uiText.meetingBar.notes}</span>
      {#if notes.trim()}
        <span class="mobile-notes-fab-dot" aria-hidden="true"></span>
      {/if}
    </button>
    <button
      type="button"
      class="mobile-actions-fab"
      class:mobile-actions-fab-flash={fabFlash}
      data-zone="actions"
      on:click={() => (showActionsModal = true)}
      aria-label={texts.sections.actionsTitle}
    >
      <IconChecklist width="20" height="20" aria-hidden="true" />
      <span class="mobile-fab-label">{uiText.meetingBar.actions}</span>
      <span class="mobile-actions-fab-count">{visibleActions.length}</span>
    </button>
  </div>
{/if}

{#if showEndSheet}
  <EndMeetingSheet
    {canSave}
    onSummarize={() => endWith(onOpenPicker)}
    onSave={() => endWith(onSave)}
    onDelete={() => endWith(onRequestDelete)}
    onCancel={() => (showEndSheet = false)}
  />
{/if}

{#if showActionsModal}
  <MobileActionsModal
    {visibleActions}
    {hiddenActions}
    {texts}
    {uiText}
    {removeAction}
    {restoreAction}
    {saveSessionData}
    {addManualAction}
    closeModal={() => (showActionsModal = false)}
  />
{/if}

{#if showNotesModal}
  <MobileNotesModal
    bind:notes
    {uiText}
    {texts}
    onSave={onSaveNotes}
    onInput={onNotesInput}
    closeModal={closeNotesModal}
  />
{/if}
