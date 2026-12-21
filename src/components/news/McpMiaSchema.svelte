<script>
  /**
   * Schéma animé de la nouveauté « Vos réunions, dans MIA » (fenêtre « Quoi
   * de neuf », FeatureNews.svelte) — l'équivalent des schémas de MIA
   * (templates/partials/feature-news/*.php du dépôt myLLM).
   *
   * Un exemple concret, en vrais mots traduits : à gauche, trois réunions
   * MyBrief ; à droite, MIA. La demande d'autorisation s'affiche, « Autoriser »
   * s'enfonce, le fil se tire de MyBrief à MIA (« Lecture seule ») ; la
   * question arrive dans MIA, une impulsion part vers MyBrief, deux réunions
   * s'allument, une impulsion revient, et MIA répond en citant sa source.
   * Boucle de CYCLE secondes.
   *
   * L'état de REPOS de chaque élément est l'état FINAL (tout branché, la
   * réponse donnée) : les animations partent de l'état caché. Mouvement réduit
   * = animations coupées = l'image finale, immobile.
   *
   * Tailles en unités du conteneur (cqw : 1 % de la largeur du cadre, 16:10),
   * pour que le dessin garde ses proportions de 320 à 640 px. Couleurs par
   * jetons (tokens.css) : MyBrief porte celle de la marque, MIA le violet.
   * Les noms de réunions sont des exemples, sans donnée réelle.
   */
  import IconShield from '~icons/solar/shield-check-linear';
  import IconCheck from '~icons/solar/check-circle-linear';
  import miaLogo from './mia.webp';

  /** uiText.featureNews.items['serveur-mcp-assistants'].schema */
  export let t;
  /** Logo de MyBrief tel que l'organisation l'a réglé (branding). */
  export let logo = '';

  const TAG_TONES = ['var(--tag-blue)', 'var(--tag-teal)', 'var(--tag-amber)'];
</script>

<div class="mm" role="img" aria-label={t.label}>
  <div class="mm-stage">
    <span class="mm-tag">{t.tag}</span>

    <!-- MyBrief : trois réunions -->
    <div class="mm-card mm-brief">
      <div class="mm-head">
        {#if logo}<img class="mm-logo" src={logo} alt="" />{/if}
        <b>MyBrief</b>
      </div>
      {#each t.meetings as meeting, i (meeting.title)}
        <div class="mm-row" class:is-hit={i < 2} style="--tone: {TAG_TONES[i % TAG_TONES.length]}">
          <span class="mm-dot" aria-hidden="true"></span>
          <span class="mm-row-text">
            <span class="mm-row-title">{meeting.title}</span>
            <span class="mm-row-date">{meeting.date}</span>
          </span>
        </div>
      {/each}
    </div>

    <!-- Le fil, puis les impulsions qui le parcourent -->
    <svg class="mm-wires" viewBox="0 0 100 62.5" aria-hidden="true">
      <path class="mm-wire" d="M38.5 35 C45 28 53 42 59.5 35" pathLength="1" />
      <path class="mm-pulse is-ask" d="M59.5 35 C53 42 45 28 38.5 35" pathLength="1" />
      <path class="mm-pulse is-reply" d="M38.5 35 C45 28 53 42 59.5 35" pathLength="1" />
    </svg>
    <span class="mm-readonly"><IconShield aria-hidden="true" />{t.readOnly}</span>

    <!-- MIA : la question, la réponse et sa source -->
    <div class="mm-card mm-mia">
      <div class="mm-head">
        <img class="mm-logo is-mia" src={miaLogo} alt="" />
        <b>MIA</b>
      </div>
      <div class="mm-ask">
        <span class="mm-who">{t.you}</span>
        {t.question}
      </div>
      <div class="mm-answer">
        <span class="mm-answer-text">{t.answer}</span>
        <span class="mm-source">
          {#if logo}<img class="mm-source-logo" src={logo} alt="" />{/if}
          {t.source}
        </span>
      </div>
    </div>

    <!-- La demande d'autorisation, au début seulement -->
    <div class="mm-consent">
      <span class="mm-consent-text">{t.consent}</span>
      <span class="mm-allow"><IconCheck aria-hidden="true" />{t.allow}</span>
    </div>
  </div>
</div>

<style>
  .mm {
    --cycle: 14s;
    --mia: var(--tag-violet);
    container-type: inline-size;
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: 10px;
    background:
      radial-gradient(circle at 20% 30%, rgba(var(--brand-rgb), 0.08), transparent 55%),
      radial-gradient(
        circle at 80% 70%,
        color-mix(in srgb, var(--mia) 12%, transparent),
        transparent 55%
      ),
      var(--surface-tint, var(--surface));
    color: var(--ink);
  }
  /* La police en cqw se pose sur un ENFANT du conteneur : sur `.mm` lui-même,
     cqw se mesurerait contre la fenêtre (texte énorme sur grand écran). */
  .mm-stage {
    position: absolute;
    inset: 0;
    font-size: 2.4cqw;
    line-height: 1.3;
  }

  .mm-tag {
    position: absolute;
    top: 3cqw;
    left: 3.5cqw;
    padding: 0.6cqw 1.6cqw;
    border-radius: 99px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink-muted);
    font-size: 2cqw;
    font-weight: 600;
    white-space: nowrap;
  }

  /* ── Cartes ── */
  .mm-card {
    position: absolute;
    top: 10.5cqw;
    height: 48cqw;
    box-sizing: border-box;
    padding: 2cqw;
    border-radius: 2cqw;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: 0 1.2cqw 3cqw rgba(15, 23, 42, 0.08);
  }
  .mm-brief {
    left: 3.5cqw;
    width: 35cqw;
  }
  .mm-mia {
    right: 3.5cqw;
    width: 37cqw;
    border-color: color-mix(in srgb, var(--mia) 35%, var(--line));
  }
  .mm-head {
    display: flex;
    align-items: center;
    gap: 1.4cqw;
    margin-bottom: 1.8cqw;
    font-size: 2.8cqw;
  }
  .mm-logo {
    width: 5.6cqw;
    height: 5.6cqw;
    object-fit: contain;
    border-radius: 50%;
    background: var(--surface);
  }
  .mm-logo.is-mia {
    background: color-mix(in srgb, var(--mia) 14%, var(--surface));
  }

  /* ── Réunions ── */
  .mm-row {
    display: flex;
    align-items: flex-start;
    gap: 1.3cqw;
    padding: 1.3cqw 1.4cqw;
    margin-bottom: 1cqw;
    border-radius: 1.4cqw;
    border: 1px solid var(--line-faint, var(--line));
    background: var(--surface);
  }
  .mm-dot {
    flex: none;
    width: 1.6cqw;
    height: 1.6cqw;
    margin-top: 0.6cqw;
    border-radius: 50%;
    background: var(--tone);
  }
  .mm-row-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .mm-row-title {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mm-row-date {
    color: var(--ink-faint);
    font-size: 2cqw;
  }
  /* Réunions retrouvées par MIA : surlignées (état final). */
  .mm-row.is-hit {
    border-color: rgba(var(--brand-rgb), 0.55);
    background: rgba(var(--brand-rgb), 0.08);
    animation: mm-hit var(--cycle) ease-in-out infinite both;
  }

  /* ── Fil ── */
  .mm-wires {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .mm-wire {
    fill: none;
    stroke: var(--mia);
    stroke-width: 0.45;
    stroke-linecap: round;
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
    animation: mm-draw var(--cycle) ease-in-out infinite both;
  }
  .mm-pulse {
    fill: none;
    stroke: var(--brand);
    stroke-width: 1.1;
    stroke-linecap: round;
    stroke-dasharray: 0.12 2;
    stroke-dashoffset: 0.12;
    opacity: 0;
  }
  .mm-pulse.is-ask {
    stroke: var(--mia);
    animation: mm-ask var(--cycle) linear infinite both;
  }
  .mm-pulse.is-reply {
    animation: mm-reply var(--cycle) linear infinite both;
  }
  .mm-readonly {
    position: absolute;
    left: 49cqw;
    top: 42cqw;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 0.6cqw;
    padding: 0.5cqw 1.3cqw;
    border-radius: 99px;
    background: var(--success-bg);
    border: 1px solid var(--success-line);
    color: var(--success-text);
    font-size: 1.9cqw;
    font-weight: 600;
    white-space: nowrap;
    animation: mm-pop-readonly var(--cycle) ease-out infinite both;
  }
  .mm-readonly :global(svg) {
    width: 2.2cqw;
    height: 2.2cqw;
  }

  /* ── Conversation MIA ── */
  .mm-ask {
    margin: 0 0 1.6cqw auto;
    max-width: 28cqw;
    padding: 1.2cqw 1.6cqw;
    border-radius: 1.8cqw 1.8cqw 0.4cqw 1.8cqw;
    background: rgba(var(--brand-rgb), 0.1);
    animation: mm-ask-in var(--cycle) ease-out infinite both;
  }
  .mm-who {
    display: block;
    font-size: 1.8cqw;
    font-weight: 700;
    color: var(--brand-text, var(--ink-muted));
  }
  .mm-answer {
    max-width: 31cqw;
    padding: 1.2cqw 1.6cqw;
    border-radius: 1.8cqw 1.8cqw 1.8cqw 0.4cqw;
    background: color-mix(in srgb, var(--mia) 12%, var(--surface));
    border: 1px solid color-mix(in srgb, var(--mia) 30%, transparent);
    animation: mm-answer-in var(--cycle) ease-out infinite both;
  }
  .mm-answer-text {
    display: block;
    font-weight: 600;
  }
  .mm-source {
    display: inline-flex;
    align-items: center;
    gap: 0.6cqw;
    margin-top: 1cqw;
    padding: 0.3cqw 1cqw 0.3cqw 0.4cqw;
    border-radius: 99px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--ink-muted);
    font-size: 1.7cqw;
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    animation: mm-source-in var(--cycle) ease-out infinite both;
  }
  .mm-source-logo {
    width: 2.4cqw;
    height: 2.4cqw;
    border-radius: 50%;
    object-fit: contain;
  }

  /* ── Autorisation (début de boucle seulement ; cachée au repos) ── */
  .mm-consent {
    position: absolute;
    left: 50cqw;
    top: 16cqw;
    width: 31cqw;
    transform: translateX(-50%);
    box-sizing: border-box;
    padding: 2cqw;
    border-radius: 2cqw;
    background: var(--surface);
    border: 1px solid var(--line-strong, var(--line));
    box-shadow: 0 2cqw 5cqw rgba(15, 23, 42, 0.18);
    text-align: center;
    opacity: 0;
    animation: mm-consent var(--cycle) ease-out infinite both;
  }
  .mm-consent-text {
    display: block;
    margin-bottom: 1.4cqw;
    font-weight: 700;
  }
  .mm-allow {
    display: inline-flex;
    align-items: center;
    gap: 0.6cqw;
    padding: 0.9cqw 2.4cqw;
    border-radius: 1.2cqw;
    background: var(--brand);
    color: #fff;
    font-weight: 700;
    animation: mm-press var(--cycle) ease-in-out infinite both;
  }
  .mm-allow :global(svg) {
    width: 2.4cqw;
    height: 2.4cqw;
  }

  /* ── Le temps : une boucle de --cycle, chaque élément à son instant ── */
  @keyframes mm-consent {
    0%,
    3% {
      opacity: 0;
      transform: translateX(-50%) translateY(2cqw) scale(0.96);
    }
    7%,
    16% {
      opacity: 1;
      transform: translateX(-50%) translateY(0) scale(1);
    }
    20%,
    100% {
      opacity: 0;
      transform: translateX(-50%) translateY(-1cqw) scale(0.98);
    }
  }
  @keyframes mm-press {
    0%,
    11% {
      transform: scale(1);
      filter: none;
    }
    13% {
      transform: scale(0.92);
      filter: brightness(0.9);
    }
    15%,
    100% {
      transform: scale(1);
      filter: none;
    }
  }
  @keyframes mm-draw {
    0%,
    17% {
      stroke-dashoffset: 1;
      opacity: 1;
    }
    26%,
    94% {
      stroke-dashoffset: 0;
      opacity: 1;
    }
    100% {
      stroke-dashoffset: 0;
      opacity: 0;
    }
  }
  @keyframes mm-pop-readonly {
    0%,
    25% {
      opacity: 0;
      transform: translateX(-50%) scale(0.8);
    }
    29%,
    94% {
      opacity: 1;
      transform: translateX(-50%) scale(1);
    }
    100% {
      opacity: 0;
      transform: translateX(-50%) scale(1);
    }
  }
  @keyframes mm-ask-in {
    0%,
    30% {
      opacity: 0;
      transform: translateY(1.5cqw);
    }
    34%,
    94% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: none;
    }
  }
  @keyframes mm-ask {
    0%,
    37% {
      opacity: 0;
      stroke-dashoffset: 0.12;
    }
    38% {
      opacity: 1;
      stroke-dashoffset: 0.12;
    }
    46% {
      opacity: 1;
      stroke-dashoffset: -1;
    }
    47%,
    100% {
      opacity: 0;
      stroke-dashoffset: -1;
    }
  }
  @keyframes mm-hit {
    0%,
    45% {
      border-color: var(--line-faint, var(--line));
      background: var(--surface);
    }
    49%,
    94% {
      border-color: rgba(var(--brand-rgb), 0.55);
      background: rgba(var(--brand-rgb), 0.08);
    }
    100% {
      border-color: var(--line-faint, var(--line));
      background: var(--surface);
    }
  }
  @keyframes mm-reply {
    0%,
    52% {
      opacity: 0;
      stroke-dashoffset: 0.12;
    }
    53% {
      opacity: 1;
      stroke-dashoffset: 0.12;
    }
    61% {
      opacity: 1;
      stroke-dashoffset: -1;
    }
    62%,
    100% {
      opacity: 0;
      stroke-dashoffset: -1;
    }
  }
  @keyframes mm-answer-in {
    0%,
    62% {
      opacity: 0;
      transform: translateY(1.5cqw);
    }
    67%,
    94% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: none;
    }
  }
  @keyframes mm-source-in {
    0%,
    68% {
      opacity: 0;
    }
    72%,
    94% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  /* Mouvement réduit : l'image finale, immobile. */
  @media (prefers-reduced-motion: reduce) {
    .mm *,
    .mm-wire,
    .mm-pulse {
      animation: none !important;
    }
  }
</style>
