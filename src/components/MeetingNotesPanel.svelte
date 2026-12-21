<script>
  /**
   * Panneau « Notes de réunion » — l'onglet « Notes » du tiroir des actions
   * et des notes (MeetingDrawer). Texte libre tapé pendant la réunion,
   * envoyé avec la transcription à la génération du résumé : il en complète
   * le contenu, et corrige l'orthographe des noms/sigles transcrits dans des
   * cas limitatifs — consigne explicite, sigle défini, mot écorché
   * (cf. buildNotesBlock, src/config/templates.js).
   *
   * Le texte prend toute la hauteur du tiroir. Le brouillon est sauvé au blur (onSave),
   * comme les champs des cartes d'action ; chaque frappe (onInput) programme
   * en plus l'écriture en base, différée — une note tapée sur une réunion
   * rouverte n'attend plus un nouveau résumé pour être gardée.
   */
  import IconNotes from '~icons/solar/notes-linear';
  import InfoHint from './ui/InfoHint.svelte';

  export let notes = '';
  export let uiText;
  export let onSave = () => {};
  export let onInput = () => {};
</script>

<div class="notes-panel">
  <div class="np-header">
    <IconNotes width="18" height="18" class="np-title-icon" />
    <span class="np-title">{uiText.notes.title}</span>
    <InfoHint label={uiText.notes.hintLabel} text={uiText.notes.hint} />
  </div>
  <div class="np-card">
    <textarea
      class="np-textarea"
      bind:value={notes}
      on:blur={onSave}
      on:input={onInput}
      placeholder={uiText.notes.placeholder}
    ></textarea>
  </div>
</div>
