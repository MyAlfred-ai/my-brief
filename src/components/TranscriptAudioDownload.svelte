<script>
  /**
   * « Télécharger l'audio », au pied de l'onglet Transcription — l'enregistrement
   * de la réunion tenu en mémoire par la page. Extrait d'App.svelte (plafonné
   * par `max-lines`). Ses styles restent globaux (style.css :
   * `.transcript-footer`, `.transcript-download-btn`) : ils règlent sa place
   * au-dessus du fondu de bas de page.
   *
   * Le lien garde son `href` (clic droit, glisser), mais le clic passe par
   * `interceptAnchorDownload` : dans l'application mobile, un lien `download`
   * ne télécharge rien.
   */
  import IconDownload from '~icons/solar/download-minimalistic-linear';
  import { uiText } from '../store.js';
  import { interceptAnchorDownload } from '../platform/download.js';

  /** L'adresse locale de l'enregistrement (`URL.createObjectURL`). */
  export let url = '';
  export let filename = '';

  $: name = filename || 'mybrief-recording.webm';
</script>

<div class="transcript-footer">
  <a
    class="transcript-download-btn"
    href={url}
    download={name}
    title={$uiText.buttons.downloadAudio}
    on:click={(e) => interceptAnchorDownload(e, url, name)}
  >
    <IconDownload width="14" height="14" aria-hidden="true" />
    <span>{$uiText.buttons.downloadAudio}</span>
  </a>
</div>
