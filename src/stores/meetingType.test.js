/**
 * La question « Quel type de réunion ? » : startRecording attend la réponse,
 * et la fenêtre disparaît dès qu'elle est donnée — y compris « Annuler ».
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import {
  meetingTypeAsked,
  meetingTypeContext,
  askMeetingType,
  answerMeetingType,
  presetMeetingType,
} from './meetingType.js';

describe('meetingType', () => {
  it('pose la question, puis rend la réponse et referme la fenêtre', async () => {
    const pending = askMeetingType();
    expect(get(meetingTypeAsked)).toBe(true);
    answerMeetingType(true);
    await expect(pending).resolves.toBe(true);
    expect(get(meetingTypeAsked)).toBe(false);
  });

  it('« Annuler » répond null : startRecording renonce à démarrer', async () => {
    const pending = askMeetingType();
    answerMeetingType(null);
    await expect(pending).resolves.toBeNull();
    expect(get(meetingTypeAsked)).toBe(false);
  });

  it('une réponse en trop (double clic) est sans effet', async () => {
    const pending = askMeetingType();
    answerMeetingType(false);
    answerMeetingType(true);
    await expect(pending).resolves.toBe(false);
  });
});

describe('meetingType — ce que la visio va ouvrir', () => {
  it('garde le contexte de la question : fenêtre de partage, ou périphérique nommé', async () => {
    const { meetingTypeContext } = await import('./meetingType.js');
    const first = askMeetingType();
    expect(get(meetingTypeContext)).toEqual({ path: 'share' });
    answerMeetingType(false);
    await first;

    const second = askMeetingType({ path: 'device', deviceLabel: 'BlackHole 2ch' });
    expect(get(meetingTypeContext)).toEqual({ path: 'device', deviceLabel: 'BlackHole 2ch' });
    answerMeetingType(true);
    await expect(second).resolves.toBe(true);
  });
});

/** Le type choisi à l'accueil (WelcomeScreen) : la question n'est plus posée. */
describe('meetingType — réponse donnée d’avance', () => {
  beforeEach(() => answerMeetingType(null));

  it('« Sur place » choisi à l’accueil : pas de question, micro seul', async () => {
    presetMeetingType(false);
    await expect(askMeetingType({ path: 'share' })).resolves.toBe(false);
    expect(get(meetingTypeAsked)).toBe(false);
  });

  it('« En visio » + son de l’ordinateur : pas de question non plus', async () => {
    presetMeetingType(true);
    await expect(askMeetingType({ path: 'device', deviceLabel: 'BlackHole' })).resolves.toBe(true);
    expect(get(meetingTypeAsked)).toBe(false);
  });

  it('« En visio » + partage d’écran : la fenêtre courte, qui fournit le clic', async () => {
    presetMeetingType(true);
    const pending = askMeetingType({ path: 'share' });
    expect(get(meetingTypeAsked)).toBe(true);
    expect(get(meetingTypeContext).share).toBe(true);
    answerMeetingType(true);
    await expect(pending).resolves.toBe(true);
  });

  it('une réponse d’avance ne sert qu’une fois, et pas au-delà d’une minute', async () => {
    presetMeetingType(false, 0);
    const late = askMeetingType({ path: 'share' }, 61_000);
    expect(get(meetingTypeAsked)).toBe(true);
    expect(get(meetingTypeContext).share).toBeUndefined();
    answerMeetingType(null);
    await late;
    presetMeetingType(false);
    await askMeetingType({ path: 'share' });
    const next = askMeetingType({ path: 'share' });
    expect(get(meetingTypeAsked)).toBe(true);
    answerMeetingType(null);
    await next;
  });
});
