/**
 * Les boutons de la zone de droite, dans l'en-tête de la réunion.
 *
 * Ce qui compte : « Actions », « Notes » et Alfred sont au même rang, chacun
 * avec sa zone (donc sa teinte) ; Alfred n'apparaît qu'en réunion en direct,
 * pour un compte qui y a droit ; et le bouton enfoncé est celui du panneau
 * ouvert.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

vi.mock('../services/aiHelpApi.js', () => ({
  fetchAiHelp: vi.fn(),
  saveAiHelpSession: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  watchAiHelp: vi.fn(),
  askAiHelp: vi.fn(),
  saveAiHelpItemState: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  searchAiHelpProjects: vi.fn(),
  saveAiHelpTagProject: vi.fn(),
}));

const store = await import('../stores/aiHelp.js');
const drawer = await import('../stores/meetingDrawer.js');
const Buttons = (await import('./MeetingDrawerButtons.svelte')).default;

const id = (char) => char.repeat(32);

function seed(over = {}) {
  store.aiHelp.update((s) => ({
    ...s,
    loaded: true,
    available: true,
    enabled: true,
    wakeWord: 'Alfred',
    meetingId: 'm1',
    items: [],
    pending: [],
    ...over,
  }));
}

beforeEach(() => {
  localStorage.clear();
  drawer.closeMeetingDrawer();
  seed();
});

describe('MeetingDrawerButtons', () => {
  it('réunion rouverte : Actions et Notes, pas d’Alfred', () => {
    render(Buttons, { actionsCount: 2 });
    expect(screen.getByRole('button', { name: /Actions/ }).dataset.zone).toBe('actions');
    expect(screen.getByRole('button', { name: 'Notes' }).dataset.zone).toBe('notes');
    expect(screen.queryByRole('button', { name: /Alfred/ })).toBeNull();
  });

  it('en direct : Alfred au même rang, sous son prénom, et il ouvre son panneau', async () => {
    render(Buttons, { alfred: 'live' });
    const alfred = screen.getByRole('button', { name: /Alfred/ });
    expect(alfred.dataset.zone).toBe('alfred');
    expect(alfred.parentElement).toBe(screen.getByRole('button', { name: 'Notes' }).parentElement);
    expect(alfred.getAttribute('aria-pressed')).toBe('false');

    await userEvent.click(alfred);
    expect(get(drawer.meetingDrawer)).toBe('alfred');
    expect(alfred.getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(alfred);
    expect(get(drawer.meetingDrawer)).toBeNull();
  });

  it('les interventions qui attendent se comptent sur le bouton d’Alfred', () => {
    seed({
      items: [
        { id: id('a'), kind: 'alert', title: 'Un', body: '', state: 'open' },
        { id: id('b'), kind: 'idea', title: 'Deux', body: '', state: 'open' },
        { id: id('c'), kind: 'alert', title: 'Vu', body: '', state: 'acknowledged' },
      ],
    });
    render(Buttons, { alfred: 'live' });
    expect(screen.getByRole('button', { name: /Alfred/ }).textContent).toContain('2');
  });

  it('réunion rouverte où Alfred est intervenu : son bouton, au même rang, sans compteur', async () => {
    // Plus de réunion en cours, et le droit n'y change rien : ce qui a été dit reste lisible.
    seed({ available: false, meetingId: null, items: [] });
    render(Buttons, { alfred: 'history' });
    const alfred = screen.getByRole('button', { name: 'Alfred' });
    expect(alfred.dataset.zone).toBe('alfred');
    expect(alfred.parentElement).toBe(screen.getByRole('button', { name: 'Notes' }).parentElement);
    await userEvent.click(alfred);
    expect(get(drawer.meetingDrawer)).toBe('alfred');
    expect(alfred.getAttribute('aria-pressed')).toBe('true');
  });

  it('en direct, sans droit à l’Aide IA : pas de bouton d’Alfred', () => {
    seed({ available: false });
    render(Buttons, { alfred: 'live' });
    expect(screen.queryByRole('button', { name: /Alfred/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Actions/ })).toBeTruthy();
  });
});
