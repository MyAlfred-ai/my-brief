/**
 * Les mots « notes » et « actions » d'une phrase prennent la couleur de leur
 * section en réunion — sans que la phrase du dictionnaire porte de balise.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import SectionText from './SectionText.svelte';

const marks = (container) =>
  [...container.querySelectorAll('.st')].map((el) => [el.textContent, el.className]);

describe('SectionText', () => {
  it('colore chaque mot de section, et garde la phrase entière', () => {
    const text = 'à partir de la transcription, des actions et des notes.';
    const { container } = render(SectionText, {
      props: { text, words: { actions: 'actions', notes: 'notes' } },
    });
    expect(container.textContent.trim()).toBe(text);
    expect(marks(container)).toEqual([
      ['actions', expect.stringContaining('st-actions')],
      ['notes', expect.stringContaining('st-notes')],
    ]);
  });

  it('ne colore que les mots entiers', () => {
    const { container } = render(SectionText, {
      props: {
        text: 'Les transactions et les annotations.',
        words: { actions: 'actions', notes: 'notes' },
      },
    });
    expect(marks(container)).toEqual([]);
  });

  it('sans mot à repérer, rend la phrase telle quelle', () => {
    const { container } = render(SectionText, { props: { text: 'Des notes.' } });
    expect(container.textContent.trim()).toBe('Des notes.');
    expect(marks(container)).toEqual([]);
  });

  it('suit la casse de la phrase, pas celle du mot donné', () => {
    const { container } = render(SectionText, {
      props: { text: 'Notes et action items.', words: { notes: 'notes', actions: 'action items' } },
    });
    expect(marks(container).map(([word]) => word)).toEqual(['Notes', 'action items']);
  });
});
