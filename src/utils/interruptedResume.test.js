/**
 * Réunion interrompue au lancement : proposée dès qu'il y a de quoi la
 * reprendre, reprise d'office seulement si elle enregistrait, il y a peu, et
 * sans partage d'écran à redemander.
 */
import { describe, it, expect } from 'vitest';
import { canOfferResume, autoResumeDelay, planInterruptedResume } from './interruptedResume.js';
import {
  INTERRUPTED_AUTO_RESUME_S,
  INTERRUPTED_AUTO_RESUME_MAX_AGE_MS,
} from '../config/constants.js';

const NOW = 1_800_000_000_000;
const session = (over = {}) => ({
  state: 'recording',
  elapsedS: 42,
  meetingId: 'm1',
  savedAt: NOW - 60_000,
  ...over,
});

describe('canOfferResume', () => {
  it('appel dans la première minute : rien de transcrit, mais la réunion est en base', () => {
    expect(canOfferResume({ session: session(), history: [] })).toBe(true);
  });

  it('une ligne transcrite suffit, même sans document en base', () => {
    expect(
      canOfferResume({ session: session({ meetingId: null }), history: [{ text: 'Bonjour' }] }),
    ).toBe(true);
  });

  it('ni ligne ni document : rien à reprendre', () => {
    expect(canOfferResume({ session: session({ meetingId: null }), history: [] })).toBe(false);
    expect(canOfferResume({ session: null, history: [{ text: 'x' }] })).toBe(false);
  });
});

describe('autoResumeDelay', () => {
  it('coupure récente d’une réunion qui enregistrait : décompte', () => {
    expect(autoResumeDelay({ session: session(), needsGesture: false, now: NOW })).toBe(
      INTERRUPTED_AUTO_RESUME_S,
    );
  });

  it('réunion en pause : jamais reprise d’office — elle se mettrait à enregistrer', () => {
    expect(
      autoResumeDelay({ session: session({ state: 'paused' }), needsGesture: false, now: NOW }),
    ).toBe(0);
  });

  it('coupure ancienne : la fenêtre attend un choix', () => {
    const old = session({ savedAt: NOW - INTERRUPTED_AUTO_RESUME_MAX_AGE_MS - 1 });
    expect(autoResumeDelay({ session: old, needsGesture: false, now: NOW })).toBe(0);
    const edge = session({ savedAt: NOW - INTERRUPTED_AUTO_RESUME_MAX_AGE_MS });
    expect(autoResumeDelay({ session: edge, needsGesture: false, now: NOW })).toBe(
      INTERRUPTED_AUTO_RESUME_S,
    );
  });

  it('ancien témoin sans date, ou horloge revenue en arrière : pas de décompte', () => {
    expect(
      autoResumeDelay({ session: session({ savedAt: null }), needsGesture: false, now: NOW }),
    ).toBe(0);
    expect(
      autoResumeDelay({ session: session({ savedAt: NOW + 5000 }), needsGesture: false, now: NOW }),
    ).toBe(0);
  });

  it('partage d’écran à redemander (son de la visio) : un geste est nécessaire', () => {
    expect(autoResumeDelay({ session: session(), needsGesture: true, now: NOW })).toBe(0);
  });
});

describe('planInterruptedResume', () => {
  it('rien à proposer : pas de décompte non plus', () => {
    const plan = planInterruptedResume(session({ meetingId: null }), [], { shareAudio: false });
    expect(plan).toEqual({ offer: false, autoResumeS: 0 });
  });

  it('téléphone (pas de partage d’écran) : proposée et reprise d’office', () => {
    const recent = session({ savedAt: Date.now() - 1000 });
    expect(planInterruptedResume(recent, [], { shareAudio: false })).toEqual({
      offer: true,
      autoResumeS: INTERRUPTED_AUTO_RESUME_S,
    });
  });

  it('ordinateur avec partage d’écran : proposée, sans décompte', () => {
    const recent = session({ savedAt: Date.now() - 1000 });
    expect(planInterruptedResume(recent, [{ text: 'x' }], { shareAudio: true })).toEqual({
      offer: true,
      autoResumeS: 0,
    });
  });
});
