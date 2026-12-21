/**
 * La zone de droite d'une réunion : actions, notes, Alfred.
 *
 * Ce qui compte : rien tant qu'elle est fermée ; un panneau à la fois, nommé
 * et teinté ; Fermer ou Échap la referment ; Alfred n'y vient qu'en réunion en
 * direct, pour un compte qui y a droit, et la scène du bas de la transcription
 * sait alors qu'elle n'a plus à montrer ses cartes ; « ouvrir la
 * conversation » mène à son panneau ; au téléphone, pas de zone.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';
import { tick } from 'svelte';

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
const Host = (await import('./MeetingDrawerHost.test.svelte')).default;
const { meetingDrawer, meetingHeadHeight, closeMeetingDrawer, toggleMeetingDrawer } =
  await import('../stores/meetingDrawer.js');

/** Une réunion rouverte où Alfred est intervenu. */
const TOLD = {
  meetingId: 'm-old',
  aiHelp: {
    items: [
      {
        id: 'a'.repeat(32),
        kind: 'answer',
        at: '2026-11-25T10:16:02.000Z',
        question: 'Quel budget a été validé ?',
        body: 'Douze mille euros.',
      },
    ],
    states: {},
  },
};

function setWide(wide) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: wide,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

/** L'Aide IA du compte ; `meetingId` vide = pas de réunion en cours. */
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
  closeMeetingDrawer();
  meetingHeadHeight.set(0);
  store.aiHelpDeskOpen.set(false);
  store.aiHelpMargin.set(false);
  setWide(true);
  seed({ available: false, meetingId: null });
});

describe('MeetingDrawer — actions et notes', () => {
  it('fermé : aucune zone, aucun panneau monté', () => {
    const { container } = render(Host);
    expect(container.querySelector('.mdw')).toBeNull();
    expect(screen.queryByText('Panneau des actions')).toBeNull();
  });

  it('ouvert sur les actions : la zone porte leur nom et leur teinte, sans onglets à elle', () => {
    toggleMeetingDrawer('actions');
    const { container } = render(Host);
    expect(screen.getByRole('complementary', { name: 'Actions' })).toBeTruthy();
    expect(container.querySelector('.mdw').dataset.zone).toBe('actions');
    expect(screen.getByText('Panneau des actions')).toBeTruthy();
    // Les trois boutons de l'en-tête SONT les onglets : pas de second jeu ici.
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('le bouton d’un autre panneau le remplace dans la même zone', async () => {
    toggleMeetingDrawer('actions');
    const { container } = render(Host);
    toggleMeetingDrawer('notes');
    await tick();
    expect(container.querySelectorAll('.mdw')).toHaveLength(1);
    expect(container.querySelector('.mdw').dataset.zone).toBe('notes');
    expect(screen.queryByText('Panneau des actions')).toBeNull();
    expect(screen.getByLabelText('Notes factices')).toBeTruthy();
  });

  it('« Replier » la referme', async () => {
    toggleMeetingDrawer('notes');
    const { container } = render(Host);
    await userEvent.click(screen.getByRole('button', { name: 'Replier' }));
    expect(get(meetingDrawer)).toBeNull();
    expect(container.querySelector('.mdw')).toBeNull();
  });

  it('Échap, depuis un champ de la zone, la referme', async () => {
    toggleMeetingDrawer('notes');
    render(Host);
    await userEvent.click(screen.getByLabelText('Notes factices'));
    await userEvent.keyboard('{Escape}');
    await tick();
    expect(get(meetingDrawer)).toBeNull();
  });
});

describe('MeetingDrawer — sous l’en-tête de la réunion', () => {
  it('elle commence sous l’en-tête, quelle que soit sa hauteur (titre sur deux lignes, boutons à la ligne)', async () => {
    toggleMeetingDrawer('notes');
    const { container } = render(Host);
    const zone = container.querySelector('.mdw');
    // En-tête pas encore mesuré : la feuille de style tient lieu de départ.
    expect(zone.style.top).toBe('');
    meetingHeadHeight.set(84);
    await tick();
    expect(zone.style.top).toBe('112px');
    meetingHeadHeight.set(132);
    await tick();
    expect(zone.style.top).toBe('160px');
  });
});

describe('MeetingDrawer — Alfred', () => {
  it('en direct, avec l’Aide IA : son panneau dans la zone, la scène est prévenue', () => {
    seed();
    toggleMeetingDrawer('alfred');
    const { container } = render(Host, { live: true });
    expect(container.querySelector('.mdw').dataset.zone).toBe('alfred');
    expect(container.querySelector('.mdw .aidk.aidk-embedded')).toBeTruthy();
    expect(get(store.aiHelpMargin)).toBe(true);
  });

  it('un autre panneau ouvert : la scène reprend ses cartes', async () => {
    seed();
    toggleMeetingDrawer('alfred');
    render(Host, { live: true });
    toggleMeetingDrawer('actions');
    await tick();
    expect(get(store.aiHelpMargin)).toBe(false);
    expect(screen.getByText('Panneau des actions')).toBeTruthy();
  });

  it('réunion rouverte : l’onglet d’Alfred resté en mémoire n’ouvre rien', () => {
    seed();
    toggleMeetingDrawer('alfred');
    const { container } = render(Host);
    expect(container.querySelector('.mdw')).toBeNull();
    expect(get(store.aiHelpMargin)).toBe(false);
  });

  it('réunion rouverte où Alfred est intervenu : la même zone, en relecture', async () => {
    seed({ available: false, meetingId: null });
    toggleMeetingDrawer('alfred');
    const { container } = render(Host, { meeting: TOLD });
    expect(container.querySelector('.mdw').dataset.zone).toBe('alfred');
    expect(screen.getByRole('complementary', { name: 'Alfred' })).toBeTruthy();
    expect(screen.getByText('Quel budget a été validé ?')).toBeTruthy();
    expect(screen.getByText('Douze mille euros.')).toBeTruthy();
    // Une relecture : pas de champ pour lui écrire, et la scène n'a rien à taire.
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(get(store.aiHelpMargin)).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Replier' }));
    expect(get(meetingDrawer)).toBeNull();
  });

  it('réunion rouverte où Alfred n’a rien dit : son onglet resté en mémoire n’ouvre rien', () => {
    toggleMeetingDrawer('alfred');
    const { container } = render(Host, { meeting: { meetingId: 'm-quiet' } });
    expect(container.querySelector('.mdw')).toBeNull();
  });

  it('l’Aide IA retirée en cours de route : son panneau se retire', async () => {
    seed();
    toggleMeetingDrawer('alfred');
    const { container } = render(Host, { live: true });
    store.aiHelp.update((s) => ({ ...s, available: false }));
    await tick();
    expect(container.querySelector('.mdw')).toBeNull();
    expect(get(store.aiHelpMargin)).toBe(false);
  });

  it('« ouvrir la conversation » (une carte, la voix) mène à son panneau, pas à une fenêtre de plus', async () => {
    seed();
    toggleMeetingDrawer('actions');
    render(Host, { live: true });
    store.aiHelpDeskOpen.set(true);
    await tick();
    expect(get(meetingDrawer)).toBe('alfred');
    expect(get(store.aiHelpDeskOpen)).toBe(false);
    expect(get(store.aiHelpMargin)).toBe(true);
  });

  it('la réunion démarre, Alfred allumé, zone fermée : elle s’ouvre sur lui', async () => {
    seed({ meetingId: null });
    render(Host, { live: true });
    expect(get(meetingDrawer)).toBeNull();
    seed({ meetingId: 'm2' });
    await tick();
    expect(get(meetingDrawer)).toBe('alfred');
  });

  it('la réunion démarre sur un autre panneau déjà ouvert, ou Alfred éteint : rien ne bouge', async () => {
    seed({ meetingId: null });
    toggleMeetingDrawer('actions');
    render(Host, { live: true });
    seed({ meetingId: 'm2' });
    await tick();
    expect(get(meetingDrawer)).toBe('actions');

    closeMeetingDrawer();
    seed({ meetingId: null });
    await tick();
    seed({ meetingId: 'm3', enabled: false });
    await tick();
    expect(get(meetingDrawer)).toBeNull();
  });

  it('repliée pendant la réunion, elle ne se rouvre pas toute seule', async () => {
    seed({ meetingId: null });
    render(Host, { live: true });
    seed({ meetingId: 'm2' });
    await tick();
    closeMeetingDrawer();
    store.aiHelp.update((s) => ({ ...s, items: [] }));
    await tick();
    expect(get(meetingDrawer)).toBeNull();
  });

  it('au téléphone : pas de zone, la scène garde la conversation', async () => {
    setWide(false);
    seed();
    toggleMeetingDrawer('alfred');
    const { container } = render(Host, { live: true });
    expect(container.querySelector('.mdw .aidk')).toBeNull();
    expect(get(store.aiHelpMargin)).toBe(false);
    store.aiHelpDeskOpen.set(true);
    await tick();
    expect(get(store.aiHelpDeskOpen)).toBe(true);
  });
});
