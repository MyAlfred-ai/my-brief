/**
 * Sélecteur de tag de la réunion — et, quand un tag est posé, les deux portes
 * de son édition : l'icône collée au bouton (sa fiche en panneau latéral) et
 * le clic droit sur le bouton (son menu, qui sait de quelle réunion il vient).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

vi.mock('../services/tagsApi.js', () => ({
  fetchTags: vi.fn(),
  saveTag: vi.fn(),
  saveTagContextRequest: vi.fn(),
  deleteTag: vi.fn(),
  setMeetingTag: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
}));

const TagSelect = (await import('./TagSelect.svelte')).default;
const { tags, tagColors } = await import('../stores/tags.js');
const { tagFiche, tagMenu, closeTagFiche, closeTagMenu } =
  await import('../stores/tagQuickEdit.js');

const ATLAS = { id: 't-atlas', label: 'Projet Atlas', color: 'teal' };

beforeEach(() => {
  tags.set([ATLAS]);
  tagColors.set(['slate', 'teal']);
  closeTagFiche();
  closeTagMenu();
});

describe('TagSelect — modifier le tag posé', () => {
  it('l’icône collée au bouton ouvre la fiche du tag', async () => {
    render(TagSelect, { meetingId: 'm-1', tagId: 't-atlas' });
    await userEvent.click(screen.getByRole('button', { name: 'Fiche du tag « Projet Atlas »' }));
    expect(get(tagFiche)).toMatchObject({ tagId: 't-atlas', focus: '' });
  });

  it('l’icône dit quand la fiche de ce tag est ouverte', async () => {
    render(TagSelect, { meetingId: 'm-1', tagId: 't-atlas' });
    const icon = screen.getByRole('button', { name: 'Fiche du tag « Projet Atlas »' });
    expect(icon.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(icon);
    expect(icon.getAttribute('aria-pressed')).toBe('true');
  });

  it('le clic droit sur le bouton ouvre le menu du tag, pour CETTE réunion', async () => {
    render(TagSelect, { meetingId: 'm-1', tagId: 't-atlas' });
    await userEvent.pointer({
      keys: '[MouseRight]',
      target: screen.getByRole('button', { name: 'Tag de la réunion' }),
    });
    expect(get(tagMenu)).toMatchObject({ tagId: 't-atlas', meetingId: 'm-1' });
  });

  it('sans tag posé : ni icône, ni menu au clic droit', async () => {
    render(TagSelect, { meetingId: 'm-1', tagId: null });
    expect(screen.queryByRole('button', { name: /^Fiche du tag/ })).toBeNull();
    await userEvent.pointer({
      keys: '[MouseRight]',
      target: screen.getByRole('button', { name: 'Tag de la réunion' }),
    });
    expect(get(tagMenu)).toBeNull();
  });
});
