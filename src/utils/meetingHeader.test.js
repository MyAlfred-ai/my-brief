/**
 * L'en-tête d'une réunion : durée lisible, et participants seulement quand
 * des voix de la visio ont été nommées.
 */
import { describe, it, expect } from 'vitest';
import { meetingDurationLabel, meetingParticipants } from './meetingHeader.js';

const T = { minutes: '{m} min', hours: '{h} h {mm}' };

describe('meetingDurationLabel', () => {
  it('minutes, puis heures et minutes sur deux chiffres', () => {
    expect(meetingDurationLabel(42 * 60 + 20, T)).toBe('42 min');
    expect(meetingDurationLabel(65 * 60, T)).toBe('1 h 05');
    expect(meetingDurationLabel(2 * 3600, T)).toBe('2 h 00');
  });

  it('au moins une minute ; rien si la durée est inconnue', () => {
    expect(meetingDurationLabel(12, T)).toBe('1 min');
    expect(meetingDurationLabel(null, T)).toBe('');
    expect(meetingDurationLabel(0, T)).toBe('');
    expect(meetingDurationLabel('abc', T)).toBe('');
  });
});

describe('meetingParticipants', () => {
  const local = (text) => ({ text, source: 'local' });
  const remote = (text, speaker) => ({ text, source: 'remote', ...(speaker ? { speaker } : {}) });

  it('réunion sur place : personne à nommer', () => {
    expect(meetingParticipants([local('Bonjour'), local('On commence')], 'Camille Durand')).toEqual(
      [],
    );
  });

  it('visio aux voix non nommées : « Visio » ne compte pas', () => {
    expect(meetingParticipants([local('Bonjour'), remote('Salut')], 'Camille Durand')).toEqual([]);
  });

  it('voix nommées : l’utilisateur et elles, dans l’ordre où ils parlent, sans doublon', () => {
    const history = [
      remote('Bonjour', 'Marie'),
      local('Salut Marie'),
      remote('Je continue'),
      remote('Moi aussi', 'Paul'),
      { offlineGapId: 'g1' },
    ];
    expect(meetingParticipants(history, 'Camille Durand')).toEqual([
      'Marie',
      'Camille Durand',
      'Paul',
    ]);
  });
});
