/**
 * Essai à la voix d'un modèle de transcription (Administration → Transcription) :
 * le micro, une session du direct sur le modèle candidat, et ce qu'il écrit.
 * Faux WebSocket, faux micro, faux AudioContext et horloge de vitest : la
 * séquence entière se joue sans réseau ni matériel.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  applyVoiceMessage,
  createVoiceTest,
  voiceTestText,
  VOICE_TEST_MAX_MS,
} from './voiceTest.js';

const DELTA = 'conversation.item.input_audio_transcription.delta';
const DONE = 'conversation.item.input_audio_transcription.completed';

describe('applyVoiceMessage — ce que le modèle écrit, segment par segment', () => {
  it('les fragments d’un segment s’ajoutent, le final les remplace', () => {
    let segments = [];
    segments = applyVoiceMessage(segments, { type: DELTA, item_id: 'a', delta: 'Bon' });
    segments = applyVoiceMessage(segments, { type: DELTA, item_id: 'a', delta: 'jour' });
    expect(segments).toEqual([{ id: 'a', text: 'Bonjour', final: false }]);
    segments = applyVoiceMessage(segments, { type: DONE, item_id: 'a', transcript: 'Bonjour.' });
    expect(segments).toEqual([{ id: 'a', text: 'Bonjour.', final: true }]);
  });

  it('garde l’ordre d’arrivée des segments, même si un final arrive en retard', () => {
    let segments = [];
    segments = applyVoiceMessage(segments, { type: DELTA, item_id: 'a', delta: 'Un' });
    segments = applyVoiceMessage(segments, { type: DELTA, item_id: 'b', delta: 'Deux' });
    segments = applyVoiceMessage(segments, { type: DONE, item_id: 'a', transcript: 'Un.' });
    expect(segments.map((s) => s.id)).toEqual(['a', 'b']);
    expect(voiceTestText(segments)).toBe('Un. Deux');
  });

  it('un final sans fragment avant lui crée son segment ; un final vide retire le sien', () => {
    let segments = applyVoiceMessage([], { type: DONE, item_id: 'a', transcript: 'Seul.' });
    expect(segments).toEqual([{ id: 'a', text: 'Seul.', final: true }]);
    segments = applyVoiceMessage(segments, { type: DELTA, item_id: 'b', delta: 'euh' });
    segments = applyVoiceMessage(segments, { type: DONE, item_id: 'b', transcript: '  ' });
    expect(segments.map((s) => s.id)).toEqual(['a']);
  });

  it('ignore ce qui n’est pas de la transcription, sans toucher à la liste', () => {
    const segments = [{ id: 'a', text: 'x', final: false }];
    expect(applyVoiceMessage(segments, { type: 'session.updated' })).toBe(segments);
    expect(applyVoiceMessage(segments, null)).toBe(segments);
  });
});

/** Faux WebSocket : open / message à la main. */
class FakeWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances = [];
  constructor(url, protocols) {
    this.url = url;
    this.protocols = protocols;
    this.readyState = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }
  send(data) {
    this.sent.push(data);
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({});
  }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  message(obj) {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
}

/** Faux AudioContext : le test pousse lui-même les trames du « micro ». */
class FakeAudioContext {
  static last = null;
  constructor() {
    this.sampleRate = 48000;
    this.destination = {};
    this.closed = false;
    FakeAudioContext.last = this;
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createScriptProcessor() {
    this.processor = { connect() {}, disconnect() {}, onaudioprocess: null };
    return this.processor;
  }
  createGain() {
    return { gain: { value: 1 }, connect() {}, disconnect() {} };
  }
  close() {
    this.closed = true;
    return Promise.resolve();
  }
  /** Une trame de micro, d'amplitude constante. */
  frame(amplitude = 0.2) {
    const data = new Float32Array(4096).fill(amplitude);
    this.processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => data } });
  }
}

function setup(over = {}) {
  const states = [];
  const track = { stop: vi.fn() };
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }));
  const openSession = vi.fn(async () => ({
    ok: true,
    data: { ok: true, model: 'gpt-transcribe', value: 'ek_secret' },
  }));
  const test = createVoiceTest({
    wsUrl: 'wss://api.test/v1/realtime?intent=transcription',
    lang: 'fr',
    openSession,
    onState: (state) => states.push(state),
    getUserMedia,
    AudioContextImpl: FakeAudioContext,
    WebSocketImpl: FakeWebSocket,
    ...over,
  });
  const last = () => states[states.length - 1];
  const socket = () => FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  /** Démarre et mène jusqu'à l'écoute : micro accordé, session ouverte, socket prêt. */
  async function listen() {
    const started = test.start();
    await vi.waitFor(() => expect(FakeWebSocket.instances.length).toBe(1));
    socket().open();
    await started;
  }
  return { test, states, last, socket, listen, track, getUserMedia, openSession };
}

describe('createVoiceTest — du micro à la transcription', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    FakeWebSocket.instances = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('demande le micro, ouvre une session sur le modèle rendu par le serveur, puis écoute', async () => {
    const { last, socket, listen, getUserMedia, openSession } = setup();
    await listen();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(openSession).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ phase: 'listening', model: 'gpt-transcribe', error: null });
    // Le modèle du serveur part dans la configuration de la session.
    expect(socket().sent.join(' ')).toContain('gpt-transcribe');
  });

  it('envoie le son du micro et affiche ce que le modèle écrit', async () => {
    const { last, socket, listen } = setup();
    await listen();
    const before = socket().sent.length;
    FakeAudioContext.last.frame();
    expect(socket().sent.length).toBe(before + 1);

    socket().message({ type: DELTA, item_id: 's1', delta: 'Bonjour' });
    expect(last().segments).toEqual([{ id: 's1', text: 'Bonjour', final: false }]);
    socket().message({ type: DONE, item_id: 's1', transcript: 'Bonjour à tous.' });
    expect(voiceTestText(last().segments)).toBe('Bonjour à tous.');
  });

  it('micro refusé : le dit, et n’ouvre AUCUNE session — rien n’est facturé', async () => {
    const denied = Object.assign(new Error('refus'), { name: 'NotAllowedError' });
    const { test, last, openSession } = setup({ getUserMedia: vi.fn().mockRejectedValue(denied) });
    await test.start();
    expect(last()).toMatchObject({ phase: 'error', error: { code: 'mic_denied' } });
    expect(openSession).not.toHaveBeenCalled();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('session refusée par le serveur : rend son erreur et relâche le micro', async () => {
    const refusal = { ok: false, status: 400, data: { error: 'provider_key_missing' } };
    const { test, last, track } = setup({ openSession: vi.fn().mockResolvedValue(refusal) });
    await test.start();
    expect(last()).toMatchObject({
      phase: 'error',
      error: { code: 'session_refused', data: { error: 'provider_key_missing' } },
    });
    expect(track.stop).toHaveBeenCalled();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('arrêter : relâche le micro, laisse au modèle le temps de finir sa phrase, puis ferme', async () => {
    const { test, last, socket, listen, track } = setup();
    await listen();
    socket().message({ type: DELTA, item_id: 's1', delta: 'Dernière phrase' });
    const before = socket().sent.length;

    test.stop();
    expect(track.stop).toHaveBeenCalled();
    expect(FakeAudioContext.last.closed).toBe(true);
    expect(last().phase).toBe('finishing');
    // Du silence est poussé après la parole : c'est lui qui fait boucler le segment.
    expect(socket().sent.length).toBeGreaterThan(before);
    expect(socket().readyState).toBe(FakeWebSocket.OPEN);

    // Le final arrive : plus rien à attendre, on ferme.
    socket().message({ type: DONE, item_id: 's1', transcript: 'Dernière phrase.' });
    expect(last()).toMatchObject({ phase: 'done' });
    expect(voiceTestText(last().segments)).toBe('Dernière phrase.');
    expect(socket().readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('arrêter sans final qui vienne : ferme quand même, après un court délai', async () => {
    const { test, last, socket, listen } = setup();
    await listen();
    test.stop();
    expect(last().phase).toBe('finishing');
    await vi.advanceTimersByTimeAsync(4000);
    expect(last().phase).toBe('done');
    expect(socket().readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('s’arrête de lui-même à la durée maximale : un essai oublié ne tourne pas', async () => {
    const { last, listen } = setup({ maxMs: 3000 });
    await listen();
    await vi.advanceTimersByTimeAsync(1000);
    expect(last().phase).toBe('listening');
    expect(last().elapsedMs).toBeGreaterThanOrEqual(800);
    await vi.advanceTimersByTimeAsync(2500);
    expect(['finishing', 'done']).toContain(last().phase);
    expect(VOICE_TEST_MAX_MS).toBe(30_000);
  });

  it('une erreur du fournisseur en cours d’essai arrête tout et se lit', async () => {
    const { last, socket, listen, track } = setup();
    await listen();
    socket().message({ type: 'error', error: { code: 'insufficient_quota', message: 'quota' } });
    expect(last()).toMatchObject({
      phase: 'error',
      error: { code: 'provider_error', data: { code: 'insufficient_quota' } },
    });
    expect(track.stop).toHaveBeenCalled();
    expect(socket().readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('détruit en cours d’essai (on quitte la page) : micro relâché, socket fermé', async () => {
    const { test, socket, listen, track } = setup();
    await listen();
    test.destroy();
    expect(track.stop).toHaveBeenCalled();
    expect(socket().readyState).toBe(FakeWebSocket.CLOSED);
  });
});
