/**
 * Le tiroir des actions et des notes : un onglet à la fois, le bouton de
 * l'onglet ouvert le referme, et l'état est retenu sur l'appareil.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';

function fakeStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    data,
  };
}

async function load(seed) {
  vi.resetModules();
  const storage = fakeStorage(seed);
  vi.stubGlobal('localStorage', storage);
  const mod = await import('./meetingDrawer.js');
  return { ...mod, storage };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe('meetingDrawer', () => {
  it('fermé d’office ; le bouton d’un onglet l’ouvre, le même le referme', async () => {
    const { meetingDrawer, toggleMeetingDrawer, storage } = await load();
    expect(get(meetingDrawer)).toBeNull();
    toggleMeetingDrawer('actions');
    expect(get(meetingDrawer)).toBe('actions');
    expect(storage.data.get('mybrief_meeting_drawer')).toBe('actions');
    toggleMeetingDrawer('notes');
    expect(get(meetingDrawer)).toBe('notes');
    toggleMeetingDrawer('notes');
    expect(get(meetingDrawer)).toBeNull();
    expect(storage.data.get('mybrief_meeting_drawer')).toBe('');
  });

  it('retrouve l’onglet laissé ouvert, ignore une valeur inconnue', async () => {
    expect(get((await load({ mybrief_meeting_drawer: 'notes' })).meetingDrawer)).toBe('notes');
    expect(get((await load({ mybrief_meeting_drawer: 'agenda' })).meetingDrawer)).toBeNull();
  });

  it('l’onglet du tiroir ne referme jamais ; Fermer referme', async () => {
    const { meetingDrawer, showMeetingDrawerTab, closeMeetingDrawer } = await load();
    showMeetingDrawerTab('notes');
    showMeetingDrawerTab('notes');
    expect(get(meetingDrawer)).toBe('notes');
    showMeetingDrawerTab('bogus');
    expect(get(meetingDrawer)).toBe('notes');
    closeMeetingDrawer();
    expect(get(meetingDrawer)).toBeNull();
  });

  it('Alfred est un troisième onglet de la même zone, retenu comme les autres', async () => {
    const { meetingDrawer, toggleMeetingDrawer, storage } = await load();
    toggleMeetingDrawer('alfred');
    expect(get(meetingDrawer)).toBe('alfred');
    expect(storage.data.get('mybrief_meeting_drawer')).toBe('alfred');
    toggleMeetingDrawer('actions');
    expect(get(meetingDrawer)).toBe('actions');
    expect(get((await load({ mybrief_meeting_drawer: 'alfred' })).meetingDrawer)).toBe('alfred');
  });

  it('sans stockage (navigation privée bloquée) : fonctionne en mémoire', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    const { meetingDrawer, toggleMeetingDrawer } = await import('./meetingDrawer.js');
    expect(get(meetingDrawer)).toBeNull();
    toggleMeetingDrawer('actions');
    expect(get(meetingDrawer)).toBe('actions');
  });
});
