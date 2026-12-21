/**
 * L'en-tête du direct : la durée (écrite par App dans #timerDisplay), l'état
 * « En pause », le titre et le tag, les boutons du tiroir.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

vi.mock('../services/tagsApi.js', () => ({
  fetchTags: vi.fn(async () => ({ ok: true, status: 200, data: { tags: [] } })),
  saveTag: vi.fn(),
  deleteTag: vi.fn(),
  setMeetingTag: vi.fn(),
}));

const LiveHeader = (await import('./LiveHeader.svelte')).default;
const { meetingDrawer, closeMeetingDrawer } = await import('../stores/meetingDrawer.js');

beforeEach(() => {
  localStorage.clear();
  closeMeetingDrawer();
});

describe('LiveHeader', () => {
  it('la durée a sa place, le titre de la réunion s’affiche', () => {
    const { container } = render(LiveHeader, { props: { title: 'Réunion de Camille Durand' } });
    expect(container.querySelector('#timerDisplay').textContent).toBe('00:00');
    expect(screen.getByText('Réunion de Camille Durand')).toBeTruthy();
    expect(screen.queryByText('En pause')).toBeNull();
  });

  it('sans titre : « Enregistrement en cours… » ; en pause, la pastille le dit', () => {
    const { container } = render(LiveHeader, { props: { title: '', paused: true } });
    expect(screen.getByText('Enregistrement en cours…')).toBeTruthy();
    expect(screen.getByText('En pause')).toBeTruthy();
    expect(container.querySelector('.lvh').classList.contains('lvh-paused')).toBe(true);
  });

  it('le tag se choisit ici ; les boutons ouvrent le tiroir', async () => {
    render(LiveHeader, { props: { actionsCount: 2 } });
    expect(screen.getByRole('button', { name: 'Tag de la réunion' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Actions/ }));
    expect(get(meetingDrawer)).toBe('actions');
  });
});
