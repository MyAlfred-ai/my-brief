/**
 * L'en-tête d'une réunion ouverte : quelle réunion (titre, jour, durée,
 * participants nommés) et les boutons du tiroir des actions et des notes.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

const MeetingHeader = (await import('./MeetingHeader.svelte')).default;
const { auth } = await import('../stores/auth.js');
const { meetingDrawer, closeMeetingDrawer } = await import('../stores/meetingDrawer.js');

const meeting = {
  meetingId: 'm1',
  title: 'Point chantier hebdomadaire',
  lastConnecion: '2026-12-07T14:30:00.000Z',
  meetingDuration: 42 * 60,
};

beforeEach(() => {
  localStorage.clear();
  closeMeetingDrawer();
  auth.set({ user: { name: 'Camille Durand', email: 'c@example.test' }, capabilities: {} });
});

describe('MeetingHeader', () => {
  it('dit quelle réunion est ouverte : titre, jour et heure, durée', () => {
    render(MeetingHeader, { props: { meeting, transcript: [] } });
    expect(screen.getByRole('heading', { level: 1, name: meeting.title })).toBeTruthy();
    const when = screen.getByText(/^Lundi 7 décembre/);
    expect(when.tagName).toBe('TIME');
    expect(screen.getByText('42 min')).toBeTruthy();
    // Sur place : personne à nommer, pas de ligne de participants.
    expect(screen.queryByTitle('Participants')).toBeNull();
  });

  it('nomme les participants quand des voix de la visio ont un nom', () => {
    const transcript = [
      { text: 'Bonjour', source: 'local' },
      { text: 'Salut', source: 'remote', speaker: 'Marie' },
    ];
    render(MeetingHeader, { props: { meeting, transcript } });
    expect(screen.getByTitle('Participants').textContent).toContain('Camille Durand, Marie');
  });

  it('pas de retour à une page : la liste reste dans la colonne', () => {
    render(MeetingHeader, { props: { meeting } });
    expect(screen.queryByRole('button', { name: 'Mes réunions' })).toBeNull();
  });

  it('les boutons ouvrent le tiroir ; le nombre d’actions reste lisible', async () => {
    render(MeetingHeader, { props: { meeting, actionsCount: 3 } });
    const actions = screen.getByRole('button', { name: /Actions/ });
    expect(actions.textContent).toContain('3');
    expect(actions.getAttribute('aria-pressed')).toBe('false');

    await userEvent.click(actions);
    expect(get(meetingDrawer)).toBe('actions');
    expect(actions.getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(get(meetingDrawer)).toBe('notes');
    await userEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(get(meetingDrawer)).toBeNull();
  });

  it('Alfred est intervenu pendant la réunion : il a son bouton, à côté d’Actions et de Notes', () => {
    const withAlfred = {
      ...meeting,
      aiHelp: { items: [{ id: 'a'.repeat(32), kind: 'idea', title: 'Une piste' }] },
    };
    render(MeetingHeader, { props: { meeting: withAlfred } });
    const zones = screen.getAllByRole('button').map((button) => button.dataset.zone);
    expect(zones).toEqual(['actions', 'notes', 'alfred']);
  });

  it('Alfred n’a rien dit : deux boutons, l’écran ne change pas', () => {
    render(MeetingHeader, { props: { meeting } });
    const zones = screen.getAllByRole('button').map((button) => button.dataset.zone);
    expect(zones).toEqual(['actions', 'notes']);
  });

  it('réunion pas encore en base : les boutons, sans titre', () => {
    render(MeetingHeader, { props: { meeting: null } });
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('button', { name: 'Notes' })).toBeTruthy();
  });
});
