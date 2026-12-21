/**
 * Onde sonore — ne tourne que visible, et ne redessine qu'une fois par pas.
 *
 * Ce qui compte ici :
 * - le dock et la barre du téléphone portent chacun une onde, montées
 *   ensemble pendant la réunion, l'une masquée par une media query. Avant, les
 *   deux boucles tournaient et nourrissaient la même trace : l'onde visible
 *   recevait deux barres par pas et défilait deux fois trop vite. Une onde que
 *   l'IntersectionObserver dit hors écran ne lit plus rien ; redevenue
 *   visible, elle reprend la trace commune ;
 * - l'écran du téléphone est tenu allumé pendant la réunion : l'onde ne doit
 *   changer le DOM qu'à chaque pas (une barre), jamais entre deux — c'est ce
 *   qui laisse l'écran immobile entre deux barres ;
 * - page cachée (autre application, écran verrouillé) : plus aucune lecture.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import { STEP_MS } from '../utils/waveHistory.js';

let observers;
let visibility;

beforeEach(() => {
  observers = [];
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  globalThis.IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb;
      observers.push(this);
    }
    observe(el) {
      this.el = el;
    }
    disconnect() {}
    show(visible) {
      this.cb([{ isIntersecting: visible, target: this.el }]);
    }
  };
});
afterEach(() => {
  vi.useRealTimers();
  delete globalThis.IntersectionObserver;
  delete document.visibilityState;
});

/** Laisse Svelte appliquer un changement d'état (mise à jour en micro-tâche). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Fait avancer les minuteries de `ms` millisecondes. */
async function run(ms) {
  await settle();
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}

const analyser = {
  fftSize: 256,
  getByteTimeDomainData: (a) => {
    for (let i = 0; i < a.length; i++) a[i] = 128 + (i % 2 ? 40 : -40);
  },
};

const setVisibility = (state) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('AudioWave', () => {
  it('masquée : aucune minuterie ; montrée : elle tourne', async () => {
    const AudioWave = (await import('./AudioWave.svelte')).default;
    render(AudioWave, { props: { analyser, active: true } });
    observers[0]?.show(false);
    await run(100);
    expect(vi.getTimerCount()).toBe(0);

    observers[0]?.show(true);
    await run(100);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('dock + barre du téléphone montés ensemble : l’onde visible garde son rythme', async () => {
    const AudioWave = (await import('./AudioWave.svelte')).default;
    const solo = render(AudioWave, { props: { analyser: { ...analyser }, active: true } });
    observers[0]?.show(true);
    await run(1000);
    const alone = solo.container.querySelectorAll('.wave-bar').length;
    solo.unmount();

    const shared = { ...analyser }; // nouvel analyser = nouvelle réunion, trace neuve
    const visible = render(AudioWave, { props: { analyser: shared, active: true } });
    render(AudioWave, { props: { analyser: shared, active: true } });
    observers[1]?.show(true);
    observers[2]?.show(false); // la copie masquée par sa media query
    await run(1000);

    expect(alone).toBeGreaterThan(5);
    expect(visible.container.querySelectorAll('.wave-bar').length).toBe(alone);
  });

  it('une barre par pas, et rien ne bouge entre deux', async () => {
    const AudioWave = (await import('./AudioWave.svelte')).default;
    const { container } = render(AudioWave, { props: { analyser: { ...analyser }, active: true } });
    observers[0]?.show(true);
    await run(10 * STEP_MS + 5);
    const bars = container.querySelectorAll('.wave-bar').length;
    expect(bars).toBeGreaterThanOrEqual(9);
    expect(bars).toBeLessThanOrEqual(10);

    // Entre deux pas, le DOM de l'onde ne change pas : aucune image à dessiner.
    const changes = [];
    const watcher = new MutationObserver((records) => changes.push(...records));
    watcher.observe(container, { subtree: true, childList: true, attributes: true });
    await run(STEP_MS / 2 - 10);
    watcher.disconnect();
    expect(changes).toHaveLength(0);
    expect(container.querySelector('.wave-track').getAttribute('style')).toBeNull();
  });

  it('page cachée : plus aucune lecture ; de retour : elle reprend', async () => {
    const AudioWave = (await import('./AudioWave.svelte')).default;
    render(AudioWave, { props: { analyser: { ...analyser }, active: true } });
    observers[0]?.show(true);
    await run(100);
    expect(vi.getTimerCount()).toBe(1);

    setVisibility('hidden');
    await run(100);
    expect(vi.getTimerCount()).toBe(0);

    setVisibility('visible');
    await run(100);
    expect(vi.getTimerCount()).toBe(1);
  });
});
