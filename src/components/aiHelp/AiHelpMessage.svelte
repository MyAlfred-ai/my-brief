<script>
  /**
   * Un échange du fil de l'Aide IA : la question qu'on lui a posée (à droite,
   * dans la teinte pleine), puis ce qu'elle a dit (à gauche, sur fond clair).
   * Une intervention spontanée n'a pas de question : sa seule bulle.
   *
   * Partagé par la conversation de la réunion en cours (AiHelpDesk) et par
   * l'onglet de relecture d'une réunion terminée (AiHelpHistory) : un même fil,
   * une même silhouette — on reconnaît après coup ce qu'on a vu pendant.
   *
   * `meta` (relecture seulement) : l'heure, et ce qu'on en a fait — une petite
   * ligne au-dessus de l'échange, jamais dans le texte du modèle.
   */
  import AiIcon from './AiIcon.svelte';
  import AiHelpCard from './AiHelpCard.svelte';

  /** L'intervention ; pour une question en attente, `{ kind: 'answer' }`. */
  export let item;
  export let name = '';
  export let myBrainUrl = '';
  /** La question, quand elle n'est pas portée par `item` (question en attente). */
  export let question = item.question || '';
  export let voice = item.voice === true;
  /** En attente de la réponse. */
  export let thinking = false;
  export let meta = '';

  $: strong = item.kind === 'alert' || item.kind === 'reminder' || item.event === 'closing';
</script>

<!-- L'heure coiffe l'ÉCHANGE : au-dessus de la question, quand il y en a une. -->
{#if meta}<p class="aih-meta">{meta}</p>{/if}
{#if question}
  <p class="aidk-me">
    {#if voice}<AiIcon name="voice" size={13} />{/if}{question}
  </p>
{/if}
<div class="aidk-ai" class:aidk-ai-strong={strong} role={thinking ? 'status' : undefined}>
  <AiHelpCard chat {thinking} {name} {item} {myBrainUrl} />
</div>

<style>
  /* Ce qu'on lui a demandé : à droite, dans la teinte pleine. */
  .aidk-me {
    align-self: flex-end;
    max-width: 86%;
    margin: 4px 0 0;
    padding: 8px 12px;
    border-radius: 16px 16px 4px 16px;
    background: var(--ai);
    color: #fff;
    font-size: calc(13px * var(--ai-scale, 1));
    line-height: 1.5;
    overflow-wrap: anywhere;
    animation: aidk-in 0.25s ease both;
  }
  .aidk-me :global(svg) {
    margin-right: 5px;
    vertical-align: -2px;
    opacity: 0.85;
  }
  /* Ce qu'elle a dit : à gauche, sur fond clair. */
  .aidk-ai {
    align-self: flex-start;
    max-width: 94%;
    padding: 9px 12px;
    border-radius: 16px 16px 16px 4px;
    background: var(--ai-soft);
    animation: aidk-in 0.25s ease both;
  }
  .aidk-ai-strong {
    box-shadow: inset 3px 0 0 var(--ai);
  }
  /* L'heure, en marge : elle situe la bulle sans s'y mêler. */
  .aih-meta {
    align-self: flex-start;
    margin: 6px 0 -4px 4px;
    font-size: calc(11.5px * var(--ai-scale, 1));
    font-variant-numeric: tabular-nums;
    color: var(--mb-text-secondary);
  }

  @keyframes aidk-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .aidk-me,
    .aidk-ai {
      animation: none;
    }
  }
</style>
