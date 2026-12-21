<script>
  /**
   * Le compte rendu affiché : un seul texte riche qu'on LIT, puis qu'on
   * modifie sur place (WYSIWYG) — décision du 2026-12-13. Toujours ouvert en
   * modification, on ne distinguait plus ce qui se clique de ce qui se lit.
   *
   * - Lecture : texte non modifiable, bouton « Modifier » au bout de la barre ;
   *   un clic dans le texte ouvre aussi la modification, curseur posé au clic.
   * - Modification : la barre de mise en forme, la page passe au blanc cernée,
   *   « Annuler » (rend le texte d'avant) et « Enregistrer ».
   *
   * L'enregistrement automatique reste (`update` → App, envoi différé) : rien
   * ne se perd si l'onglet se ferme en cours de route. « Annuler » renvoie donc
   * l'ancien texte par le même chemin (`update` puis `blur`, qui envoie tout de
   * suite). Les boutons ne prennent pas le focus (mousedown|preventDefault) :
   * sinon l'éditeur, en le perdant, enverrait le texte modifié juste avant
   * l'ancien — deux envois dans le désordre.
   *
   * Changer de compte rendu (`docKey`, la version affichée) ramène en lecture.
   * Sorti d'App.svelte (plafonné) : App lui passe le texte et l'état
   * d'enregistrement, et reçoit `update` / `blur` comme de l'éditeur avant.
   */
  import { createEventDispatcher } from 'svelte';
  import { uiText } from '../store.js';
  import MarkdownEditor from './lazy/MarkdownEditor.svelte';
  import SummarySaveStatus from './SummarySaveStatus.svelte';
  import IconPen from '~icons/solar/pen-linear';

  export let html = '';
  /** Identifiant du compte rendu affiché : en changer referme la modification. */
  export let docKey = null;
  /** État de l'enregistrement automatique (SummarySaveStatus). */
  export let saveState = 'idle';

  const dispatch = createEventDispatcher();
  let editing = false;
  let snapshot = '';
  let focusPos = null;

  $: E = $uiText.editor;

  let shownKey = docKey;
  $: if (docKey !== shownKey) {
    shownKey = docKey;
    editing = false;
  }

  function startEdit(pos = null) {
    snapshot = html;
    focusPos = pos;
    editing = true;
  }

  function save() {
    dispatch('blur', { html });
    editing = false;
  }

  function cancel() {
    if (html !== snapshot) {
      dispatch('update', { html: snapshot });
      dispatch('blur', { html: snapshot });
    }
    editing = false;
  }
</script>

<MarkdownEditor
  {html}
  labels={E}
  editable={editing}
  {focusPos}
  on:update
  on:blur
  on:requestedit={(e) => startEdit(e.detail?.pos ?? null)}
>
  <svelte:fragment slot="status">
    <SummarySaveStatus state={saveState} labels={E} />
    <button type="button" class="sd-btn" on:mousedown|preventDefault on:click={cancel}
      >{E.cancelEdit}</button
    >
    <button type="button" class="sd-btn sd-primary" on:mousedown|preventDefault on:click={save}
      >{E.saveEdit}</button
    >
  </svelte:fragment>
  <svelte:fragment slot="readbar">
    <SummarySaveStatus state={saveState} labels={E} />
    <button type="button" class="sd-btn" title={E.editTitle} on:click={() => startEdit()}>
      <IconPen width="16" height="16" aria-hidden="true" />{E.edit}
    </button>
  </svelte:fragment>
</MarkdownEditor>

<style>
  .sd-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 14px;
    border: none;
    border-radius: 999px;
    background: #fff;
    box-shadow: inset 0 0 0 1px var(--mb-border-card);
    color: var(--ink);
    font-family: 'Lexend', sans-serif;
    font-size: 13.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      box-shadow 0.12s ease,
      color 0.12s ease,
      background 0.12s ease;
  }
  .sd-btn:hover {
    box-shadow: inset 0 0 0 1.5px var(--brand);
  }
  .sd-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
  .sd-primary {
    background: var(--brand);
    box-shadow: none;
    color: #fff;
  }
  .sd-primary:hover {
    background: var(--brand-strong);
    box-shadow: none;
  }
</style>
