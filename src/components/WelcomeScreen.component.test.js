/**
 * L'accueil — un seul geste, « Démarrer ». « Sur place / En visio » répond
 * d'avance à « Quel type de réunion ? » (stores/meetingType.js), là seulement
 * où la visio s'entend ; « Avant de démarrer » règle le tag, qui attend la
 * réunion.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

// Le sélecteur de tag de « Avant de démarrer » lit le catalogue : coupé.
vi.mock('../services/tagsApi.js', () => ({
  fetchTags: vi.fn(async () => ({ ok: true, status: 200, data: { tags: [] } })),
  saveTag: vi.fn(),
  deleteTag: vi.fn(),
  setMeetingTag: vi.fn(),
}));

// Ordinateur dont le navigateur partage l'audio d'un onglet : la visio s'entend.
const capture = { desktop: true, shareAudio: true };
vi.mock('../utils/browserAudioSupport.js', () => ({
  currentAudioCaptureSupport: () => capture,
}));

const WelcomeScreen = (await import('./WelcomeScreen.svelte')).default;
const { askMeetingType, answerMeetingType, meetingTypeAsked } =
  await import('../stores/meetingType.js');
const { applyQuota, resetQuota } = await import('../stores/quota.js');
const { auth } = await import('../stores/auth.js');
const { tags } = await import('../stores/tags.js');
const { get } = await import('svelte/store');

function setup(props = {}) {
  const onStart = vi.fn();
  render(WelcomeScreen, { props: { onStart, ...props } });
  return { onStart };
}
const startButton = () => screen.getByRole('button', { name: /Démarrer/ });

beforeEach(() => {
  localStorage.clear();
  capture.desktop = true;
  capture.shareAudio = true;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getDisplayMedia: vi.fn(),
      getUserMedia: vi.fn(),
      enumerateDevices: vi.fn(async () => []),
    },
  });
  resetQuota();
  tags.set([]);
  auth.set({ user: { name: 'Camille Durand', email: 'c@example.test' }, capabilities: {} });
  answerMeetingType(null);
});

describe('WelcomeScreen', () => {
  it('salue par le prénom et démarre d’un clic', async () => {
    const { onStart } = setup();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Camille');
    await userEvent.click(startButton());
    expect(onStart).toHaveBeenCalledWith(null);
  });

  it('« Sur place » : la question du type n’est plus posée, micro seul', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: /Sur place/ }));
    await userEvent.click(startButton());
    await expect(askMeetingType({ path: 'share' })).resolves.toBe(false);
    expect(get(meetingTypeAsked)).toBe(false);
  });

  it('« En visio » est retenu sur l’appareil', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: /En visio/ }));
    expect(localStorage.getItem('mybrief_meeting_mode')).toBe('visio');
    expect(screen.getByRole('button', { name: /En visio/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('téléphone (pas de son de visio) : pas de choix, la question garde sa forme', async () => {
    capture.desktop = false;
    capture.shareAudio = false;
    setup();
    expect(screen.queryByRole('button', { name: /En visio/ })).toBeNull();
    await userEvent.click(startButton());
    const pending = askMeetingType({ path: 'share' });
    expect(get(meetingTypeAsked)).toBe(true);
    answerMeetingType(null);
    await pending;
  });

  it('le consentement des participants est rappelé sous le bouton', () => {
    setup();
    expect(document.querySelector('.home-consent').textContent).toMatch(/participants/);
  });

  it('quota épuisé : le bouton le dit, et reste à App pour l’expliquer', async () => {
    applyQuota({ unlimited: false, limitMinutes: 60, usedSeconds: 3600, exhausted: true });
    const { onStart } = setup();
    expect(startButton().textContent).toContain('Quota atteint');
    await userEvent.click(startButton());
    expect(onStart).toHaveBeenCalled();
  });

  it('accès au micro en cours : le bouton attend', () => {
    setup({ busy: true });
    expect(startButton().disabled).toBe(true);
  });

  it('« Avant de démarrer » s’ouvre, et démarre avec le tag choisi', async () => {
    tags.set([{ id: 'tag-client', label: 'Client X', color: 'red' }]);
    const { onStart } = setup();
    await userEvent.click(screen.getByRole('button', { name: /Avant de démarrer|Options/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    await userEvent.click(dialog.querySelector('.ts-btn'));
    await userEvent.click(
      [...document.querySelectorAll('.tp-item, [role="option"], [role="menuitem"]')].find((el) =>
        el.textContent.includes('Client X'),
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: /^Démarrer$/ }));
    expect(onStart).toHaveBeenCalledWith('tag-client');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
