<script>
  /**
   * Une phrase où les mots « notes » et « actions » portent la couleur de leur
   * section en réunion (la zone de droite : Actions à la couleur de la marque,
   * Notes en `--notes`, Alfred en `--ai`). Une même couleur pour une même
   * chose, de la réunion aux réglages : on reconnaît de quoi on parle avant de
   * lire.
   *
   * La phrase reste un texte ordinaire du dictionnaire (uiText.js) : ce sont
   * les MOTS qu'on y repère, pas des balises qu'on y aurait glissées — la
   * traduire ne demande rien de plus. `words` donne, par section, le mot tel
   * qu'il s'écrit dans cette langue.
   */
  export let text = '';
  /** @type {{actions?: string, notes?: string, aiHelp?: string}} */
  export let words = {};

  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Découpe en morceaux : du texte, ou un mot de section. Mots entiers
  // seulement — « actions » ne s'allume pas dans « transactions ».
  $: parts = (() => {
    const entries = Object.entries(words).filter(([, word]) => word);
    if (!entries.length) return [{ text }];
    const kindOf = new Map(entries.map(([kind, word]) => [word.toLowerCase(), kind]));
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(${entries.map(([, word]) => escape(word)).join('|')})(?![\\p{L}\\p{N}])`,
      'giu',
    );
    const out = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > last) out.push({ text: text.slice(last, match.index) });
      out.push({ text: match[0], kind: kindOf.get(match[0].toLowerCase()) });
      last = match.index + match[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  })();
</script>

{#each parts as part, index (index)}{#if part.kind}<span class="st st-{part.kind}">{part.text}</span
    >{:else}{part.text}{/if}{/each}

<style>
  .st {
    padding: 0 0.3em;
    border-radius: 5px;
    font-weight: 600;
    white-space: nowrap;
  }
  /* Actions : la couleur de la marque, comme le bouton « Actions » en réunion. */
  .st-actions {
    background: var(--brand-soft-12);
    color: var(--brand-text);
  }
  .st-notes {
    background: var(--notes-soft);
    color: var(--notes-ink);
  }
  .st-aiHelp {
    background: var(--ai-soft-strong);
    color: var(--ai-ink);
  }
</style>
