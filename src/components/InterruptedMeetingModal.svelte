<script>
  /**
   * « Réunion interrompue » — la réunion n'a pas été arrêtée (application tuée
   * pendant un appel, page fermée) : la reprendre, ou la terminer.
   *
   * Avec `autoResumeS`, la fenêtre décompte puis reprend d'elle-même (quand et
   * pourquoi : utils/interruptedResume.js). « Ne pas reprendre
   * automatiquement » arrête le décompte et laisse la fenêtre attendre un choix.
   *
   * Le fond ne décide rien : un toucher à côté des boutons ne doit pas clore la
   * réunion, et le bouton retour d'Android l'ignore (`aria-labelledby` lu par
   * utils/backNavigation.js). Styles : classes `.delete-modal-*` de style.css.
   */
  import { onDestroy } from 'svelte';
  import IconPlayCircle from '~icons/solar/play-circle-linear';
  import { uiText } from '../store.js';
  import { fill } from '../utils/i18nFormat.js';

  /** Secondes avant la reprise d'office ; 0 = attendre un choix. */
  export let autoResumeS = 0;
  export let onResume = () => {};
  export let onEnd = () => {};

  let remaining = autoResumeS;
  let timer = null;

  function stopCountdown() {
    if (timer) clearInterval(timer);
    timer = null;
    remaining = 0;
  }

  if (autoResumeS > 0) {
    timer = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) return;
      stopCountdown();
      onResume();
    }, 1000);
  }

  function choose(action) {
    stopCountdown();
    action();
  }

  onDestroy(stopCountdown);
</script>

<div
  class="delete-modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-labelledby="resume-session-modal-title"
>
  <div class="delete-modal">
    <div class="delete-modal-icon">
      <IconPlayCircle width="28" height="28" style="color: var(--mb-orange)" />
    </div>
    <h2 id="resume-session-modal-title" class="delete-modal-title">
      {$uiText.modals.resumeInterruptedTitle}
    </h2>
    <p class="delete-modal-body">{$uiText.modals.resumeInterruptedBody}</p>
    {#if remaining > 0}
      <p class="resume-modal-countdown" role="status">
        {fill($uiText.modals.autoResumeIn, { seconds: remaining })}
        <button type="button" class="resume-modal-keep" on:click={stopCountdown}
          >{$uiText.modals.autoResumeCancel}</button
        >
      </p>
    {/if}
    <div class="delete-modal-actions">
      <button class="delete-modal-cancel" on:click={() => choose(onEnd)}
        >{$uiText.modals.endInterrupted}</button
      >
      <button class="delete-modal-confirm resume-modal-confirm" on:click={() => choose(onResume)}
        >{$uiText.modals.resume}</button
      >
    </div>
  </div>
</div>
