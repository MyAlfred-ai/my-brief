/**
 * Pause système : un appel (page cachée ou micro tombé dans la minute) reprend
 * seul au retour ; un bouton de casque reste une pause.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSystemPause } from './systemPause.js';

const timing = { windowMs: 60_000, settleMs: 1500, forceMs: 10_000 };

function setup({ paused = true, interrupted = false } = {}) {
  let t = 0;
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  const state = { paused, interrupted };
  const resume = vi.fn(() => (state.paused = false));
  const sp = createSystemPause({
    isPaused: () => state.paused,
    isInterrupted: () => state.interrupted,
    resume,
    doc,
    now: () => t,
    timing,
  });
  const advance = (ms) => {
    t += ms;
    vi.advanceTimersByTime(ms);
  };
  const setVisibility = (v) => {
    doc.visibilityState = v;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return { sp, state, resume, advance, setVisibility };
}

describe('createSystemPause', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('appel : page cachée puis revenue → reprise, avec la durée de la pause', () => {
    const { sp, resume, advance, setVisibility } = setup();
    sp.paused();
    advance(3000);
    setVisibility('hidden'); // écran d'appel
    advance(120_000);
    expect(resume).not.toHaveBeenCalled();
    setVisibility('visible');
    advance(1000);
    expect(resume).not.toHaveBeenCalled(); // laisse au micro le temps de revenir
    advance(1000);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(resume.mock.calls[0][0].durationMs).toBe(3000 + 120_000 + 2000);
    expect(sp.armed).toBe(false);
  });

  it('bouton de casque : page visible, micro sain → la pause reste une pause', () => {
    const { sp, resume, advance } = setup();
    sp.paused();
    advance(61_000);
    expect(sp.armed).toBe(false);
    advance(300_000);
    expect(resume).not.toHaveBeenCalled();
  });

  it('caché APRÈS la fenêtre (pause voulue, puis écran verrouillé) : pas de reprise', () => {
    const { sp, resume, advance, setVisibility } = setup();
    sp.paused();
    advance(62_000);
    setVisibility('hidden');
    advance(10_000);
    setVisibility('visible');
    advance(20_000);
    expect(resume).not.toHaveBeenCalled();
  });

  it('micro tombé sans que la page se cache : reprise quand il revient', () => {
    const { sp, state, resume, advance } = setup();
    sp.paused();
    advance(2000);
    state.interrupted = true;
    advance(1000);
    expect(sp.armed).toBe(true);
    advance(5000);
    expect(resume).not.toHaveBeenCalled(); // micro encore pris
    state.interrupted = false;
    advance(1000);
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('micro encore bloqué au retour (iOS attend un toucher) : reprise forcée au bout du délai', () => {
    const { sp, state, resume, advance, setVisibility } = setup();
    sp.paused();
    setVisibility('hidden');
    state.interrupted = true;
    advance(60_000);
    setVisibility('visible');
    advance(9000);
    expect(resume).not.toHaveBeenCalled();
    advance(1000);
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('l’utilisateur a repris (ou terminé) entre-temps : rien d’office', () => {
    const { sp, state, resume, advance, setVisibility } = setup();
    sp.paused();
    setVisibility('hidden');
    advance(10_000);
    state.paused = false; // « Reprendre », ou réunion terminée
    setVisibility('visible');
    advance(5000);
    expect(resume).not.toHaveBeenCalled();
    expect(sp.armed).toBe(false);
  });

  it('clear() désarme : plus d’écoute ni de minuteur', () => {
    const { sp, resume, advance, setVisibility } = setup();
    sp.paused();
    setVisibility('hidden');
    sp.clear();
    setVisibility('visible');
    advance(20_000);
    expect(resume).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
