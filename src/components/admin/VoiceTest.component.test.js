/**
 * Essai à la voix, à l'écran : un bouton, le chronomètre, le texte qui
 * s'écrit. La mécanique (micro, socket) est celle de lib/realtime/voiceTest.js,
 * testée à part : ici une fabrique factice pousse les états.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

const { openTranscriptionVoiceTest } = vi.hoisted(() => ({
  openTranscriptionVoiceTest: vi.fn(),
}));
vi.mock('../../services/adminUsersApi.js', () => ({ openTranscriptionVoiceTest }));

import VoiceTest from './VoiceTest.svelte';
import { uiTextData } from '../../config/uiText.js';

const t = uiTextData.fr.adminAi.voiceTest;
const IDLE = { phase: 'idle', segments: [], level: 0, elapsedMs: 0, model: '', error: null };

/** Fabrique factice : garde ce qu'on lui a passé, et laisse le test pousser des états. */
function fakeFactory() {
  const made = { deps: null, start: vi.fn(), stop: vi.fn(), destroy: vi.fn() };
  const factory = (deps) => {
    made.deps = deps;
    return { start: made.start, stop: made.stop, destroy: made.destroy };
  };
  const push = (patch) => made.deps.onState({ ...IDLE, ...patch });
  return { factory, made, push };
}

const mount = (props = {}) => {
  const fake = fakeFactory();
  const view = render(VoiceTest, {
    props: {
      model: 'gpt-transcribe',
      modelName: 'GPT Transcribe',
      factory: fake.factory,
      ...props,
    },
  });
  return { ...fake, ...view };
};

describe('VoiceTest', () => {
  beforeEach(() => vi.clearAllMocks());

  it('au repos : un bouton « Parler », et ce que l’essai fait', () => {
    mount();
    expect(screen.getByRole('button', { name: t.start })).toBeTruthy();
    expect(screen.getByText(t.hint)).toBeTruthy();
  });

  it('« Parler » lance l’essai ; la session se demande pour le modèle et la clé COURANTS', async () => {
    const { made } = mount({ providerKey: 'cle-collee' });
    await userEvent.click(screen.getByRole('button', { name: t.start }));
    expect(made.start).toHaveBeenCalledTimes(1);
    // La fabrique reçoit de quoi ouvrir la session : c'est elle qui l'appelle.
    await made.deps.openSession();
    expect(openTranscriptionVoiceTest).toHaveBeenCalledWith('gpt-transcribe', 'cle-collee', 'fr');
    expect(made.deps.wsUrl).toMatch(/^wss:\/\//);
  });

  it('pendant l’écoute : « Arrêter », le temps écoulé, et le texte qui s’écrit', async () => {
    const { made, push } = mount();
    await userEvent.click(screen.getByRole('button', { name: t.start }));
    push({
      phase: 'listening',
      elapsedMs: 7300,
      model: 'gpt-transcribe',
      segments: [
        { id: 'a', text: 'Bonjour à tous.', final: true },
        { id: 'b', text: 'On commence par', final: false },
      ],
    });
    await screen.findByRole('button', { name: t.stop });
    expect(screen.getByText('0:07 / 0:30')).toBeTruthy();
    const out = screen.getByRole('status');
    expect(out.textContent).toContain('Bonjour à tous.');
    // Ce qui n'est pas encore mis au propre se distingue.
    expect(out.querySelector('.vt-live').textContent).toContain('On commence par');
    await userEvent.click(screen.getByRole('button', { name: t.stop }));
    expect(made.stop).toHaveBeenCalledTimes(1);
  });

  it('terminé : la durée, le modèle entendu, et « Recommencer »', async () => {
    const { push } = mount();
    push({
      phase: 'done',
      elapsedMs: 12400,
      model: 'gpt-transcribe',
      segments: [{ id: 'a', text: 'Bonjour à tous.', final: true }],
    });
    await screen.findByRole('button', { name: t.again });
    expect(screen.getByText(/12 s/)).toBeTruthy();
    expect(screen.getByText(/GPT Transcribe/)).toBeTruthy();
  });

  it('terminé sans un mot : le dit, plutôt qu’un cadre vide', async () => {
    const { push } = mount();
    push({ phase: 'done', elapsedMs: 5000, model: 'gpt-transcribe', segments: [] });
    expect(await screen.findByText(t.empty)).toBeTruthy();
  });

  it('micro refusé : la raison, en clair', async () => {
    const { push } = mount();
    push({ phase: 'error', error: { code: 'mic_denied' } });
    expect((await screen.findByRole('alert')).textContent).toContain(t.errors.mic_denied);
  });

  it('session refusée : le message du serveur, traduit par l’écran qui l’héberge', async () => {
    const messageFor = vi.fn(() => 'Clé Mistral manquante.');
    const { push } = mount({ messageFor });
    push({
      phase: 'error',
      error: { code: 'session_refused', data: { error: 'provider_key_missing' } },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Clé Mistral manquante.');
    expect(messageFor).toHaveBeenCalledWith({ error: 'provider_key_missing' });
  });

  it('désactivé (clé manquante) : le bouton ne lance rien', () => {
    mount({ disabled: true });
    expect(screen.getByRole('button', { name: t.start }).disabled).toBe(true);
  });

  it('quitter l’écran relâche le micro', () => {
    const { made, unmount } = mount();
    unmount();
    expect(made.destroy).toHaveBeenCalledTimes(1);
  });
});
