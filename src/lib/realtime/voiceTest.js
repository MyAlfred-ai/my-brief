/**
 * Essai À LA VOIX d'un modèle de transcription — Administration → Pendant la
 * réunion → Transcription. L'administrateur parle quelques secondes et lit ce
 * que le modèle écrit : « ce modèle est accessible » (le test d'accès) ne dit
 * pas s'il entend bien un accent, un sigle maison, un débit rapide.
 *
 * C'est le DIRECT d'une réunion, en petit : le même canal (channel.js) et les
 * mêmes dialectes, donc ce qu'on lit ici est ce qu'une réunion écrira. Rien
 * d'autre n'en est repris — ni superviseur, ni rotation, ni chien de garde :
 * l'essai dure trente secondes au plus, une coupure se dit et on recommence.
 *
 * Trois choix, qu'aucun écran ne montre :
 *   - le micro AVANT la session. Un micro refusé n'ouvre aucune session chez
 *     le fournisseur : rien n'est facturé pour un essai qui n'a pas eu lieu ;
 *   - un PLAFOND de durée (`maxMs`). La minute d'essai est facturée à
 *     l'organisation ; un essai oublié dans un onglet ne tourne pas ;
 *   - du SILENCE poussé après « Arrêter ». La détection de fin de parole du
 *     fournisseur attend un blanc pour boucler la dernière phrase : sans lui,
 *     couper le micro net laissait le dernier segment sans son texte final.
 *     Le socket reste ouvert le temps que ce final arrive, puis se ferme.
 *
 * Rien n'est enregistré : ni réunion, ni audio, ni texte. L'audio va du
 * navigateur au fournisseur, sans passer par le serveur de myBrief.
 */
import { createRealtimeChannel } from './channel.js';

/** Durée maximale d'un essai. */
export const VOICE_TEST_MAX_MS = 30_000;
/** Silence poussé après l'arrêt, pour que le dernier segment se boucle. */
const TAIL_SILENCE_MS = 1200;
/** Attente du dernier texte final avant de fermer le socket. */
const TAIL_WAIT_MS = 3000;
/** Cadence de mise à jour du chronomètre et du niveau du micro. */
const TICK_MS = 200;
/** Taille des trames du micro (échantillons), celle du direct d'une réunion. */
const FRAME_SIZE = 4096;

const DELTA = 'conversation.item.input_audio_transcription.delta';
const COMPLETED = 'conversation.item.input_audio_transcription.completed';

/**
 * Applique un message du direct (traduit par le dialecte dans la langue
 * d'OpenAI) à la liste des segments. Pure : rend la MÊME liste si rien ne
 * change.
 *
 * @typedef {{id: string, text: string, final: boolean}} VoiceSegment
 * @param {VoiceSegment[]} segments
 * @param {object|null} message
 * @returns {VoiceSegment[]}
 */
export function applyVoiceMessage(segments, message) {
  if (!message || (message.type !== DELTA && message.type !== COMPLETED)) return segments;
  const id = String(message.item_id ?? '');
  const index = segments.findIndex((segment) => segment.id === id);
  if (message.type === DELTA) {
    if (!message.delta) return segments;
    if (index === -1) return [...segments, { id, text: message.delta, final: false }];
    // Un fragment tardif ne rouvre pas un segment déjà mis au propre.
    if (segments[index].final) return segments;
    return segments.map((segment, i) =>
      i === index ? { ...segment, text: segment.text + message.delta } : segment,
    );
  }
  const text = String(message.transcript ?? '').trim();
  // Un final vide (un bruit, un souffle) : le segment n'a rien à montrer.
  if (!text) return index === -1 ? segments : segments.filter((_, i) => i !== index);
  if (index === -1) return [...segments, { id, text, final: true }];
  return segments.map((segment, i) => (i === index ? { id, text, final: true } : segment));
}

/** Le texte de l'essai, d'un seul tenant. */
export const voiceTestText = (segments) =>
  segments
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join(' ');

/**
 * @typedef {object} VoiceTestState
 * @property {'idle'|'starting'|'listening'|'finishing'|'done'|'error'} phase
 * @property {VoiceSegment[]} segments
 * @property {number} level     - niveau du micro, 0 à 1
 * @property {number} elapsedMs
 * @property {string} model     - le modèle réellement ouvert, dit par le serveur
 * @property {{code: string, data?: object}|null} error - `mic_denied`,
 *   `mic_unavailable`, `session_refused` (data = réponse du serveur),
 *   `connection_failed`, `connection_lost`, `provider_error` (data = {code, message})
 */

/**
 * @param {object} deps
 * @param {string} deps.wsUrl - URL wss du direct (celle d'une réunion)
 * @param {string|(() => string)} [deps.lang] - langue transcrite ; une
 *   fonction est lue au DÉPART de chaque essai (la langue de l'interface peut changer)
 * @param {() => Promise<{ok: boolean, data: object}>} deps.openSession - POST
 *   /admin/settings/ai/voice-test (contrat apiClient) : `{model, value}`
 * @param {(state: VoiceTestState) => void} deps.onState
 * @param {(constraints: object) => Promise<MediaStream>} [deps.getUserMedia]
 * @param {typeof AudioContext} [deps.AudioContextImpl]
 * @param {typeof WebSocket} [deps.WebSocketImpl]
 * @param {number} [deps.maxMs]
 */
export function createVoiceTest({
  wsUrl,
  lang = 'fr',
  openSession,
  onState,
  getUserMedia = (constraints) => navigator.mediaDevices.getUserMedia(constraints),
  AudioContextImpl = globalThis.AudioContext || globalThis.webkitAudioContext,
  WebSocketImpl = globalThis.WebSocket,
  maxMs = VOICE_TEST_MAX_MS,
}) {
  /** @type {VoiceTestState} */
  let state = { phase: 'idle', segments: [], level: 0, elapsedMs: 0, model: '', error: null };
  const set = (patch) => {
    state = { ...state, ...patch };
    onState(state);
  };

  // Chaque essai a son numéro : une étape asynchrone qui aboutit après un
  // arrêt (ou un second départ) se reconnaît périmée et ne touche à rien.
  let run = 0;
  let stream = null;
  let audio = null; // { context, source, processor, sink }
  let channel = null;
  let ticker = null;
  let tailTimer = null;
  let level = 0;

  function releaseAudio() {
    clearInterval(ticker);
    ticker = null;
    if (audio) {
      audio.processor.onaudioprocess = null;
      for (const node of [audio.source, audio.processor, audio.sink]) {
        try {
          node.disconnect();
        } catch {}
      }
      try {
        audio.context.close();
      } catch {}
      audio = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
  }

  function closeChannel() {
    clearTimeout(tailTimer);
    tailTimer = null;
    channel?.close();
    channel = null;
  }

  function fail(code, data) {
    run += 1;
    releaseAudio();
    closeChannel();
    set({ phase: 'error', level: 0, error: data === undefined ? { code } : { code, data } });
  }

  function finish() {
    if (state.phase !== 'finishing') return;
    closeChannel();
    set({ phase: 'done' });
  }

  function onMessage(message, mine) {
    if (mine !== run) return;
    if (message?.type === 'error') {
      fail('provider_error', {
        code: message.error?.code || '',
        message: message.error?.message || '',
      });
      return;
    }
    const segments = applyVoiceMessage(state.segments, message);
    if (segments === state.segments) return;
    set({ segments });
    // Après l'arrêt, on n'attendait plus que les textes finals.
    if (state.phase === 'finishing' && segments.every((segment) => segment.final)) finish();
  }

  async function start() {
    if (['starting', 'listening', 'finishing'].includes(state.phase)) return;
    const mine = ++run;
    level = 0;
    set({ phase: 'starting', segments: [], level: 0, elapsedMs: 0, model: '', error: null });

    try {
      stream = await getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      if (mine !== run) return;
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      fail(denied ? 'mic_denied' : 'mic_unavailable');
      return;
    }
    if (mine !== run) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    const res = await openSession();
    if (mine !== run) return;
    if (!res?.ok || !res.data?.value) {
      fail('session_refused', res?.data);
      return;
    }
    const model = res.data.model || '';

    channel = createRealtimeChannel({
      wsUrl,
      getModel: () => model,
      WebSocketImpl,
      onMessage: (message) => onMessage(message, mine),
      onUnexpectedClose: () => {
        if (mine === run && state.phase === 'listening') fail('connection_lost');
      },
    });
    try {
      await channel.rotate({
        secret: res.data.value,
        lang: typeof lang === 'function' ? lang() : lang,
      });
    } catch {
      // Une erreur du fournisseur à l'ouverture a déjà été dite par onMessage.
      if (mine === run) fail('connection_failed');
      return;
    }
    if (mine !== run) return;

    const context = new AudioContextImpl();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(FRAME_SIZE, 1, 1);
    // Un ScriptProcessor ne tourne que relié à la sortie : un gain nul l'y
    // relie sans rien faire entendre.
    const sink = context.createGain();
    sink.gain.value = 0;
    processor.onaudioprocess = (event) => {
      const frame = event.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
      level = Math.min(1, Math.sqrt(sum / frame.length) * 4);
      channel?.sendAudioFrame(frame, context.sampleRate);
    };
    source.connect(processor);
    processor.connect(sink);
    sink.connect(context.destination);
    audio = { context, source, processor, sink };

    const startedAt = Date.now();
    set({ phase: 'listening', model });
    ticker = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      set({ elapsedMs: Math.min(elapsed, maxMs), level });
      if (elapsed >= maxMs) stop();
    }, TICK_MS);
  }

  function stop() {
    if (state.phase === 'starting') {
      run += 1;
      releaseAudio();
      closeChannel();
      set({ phase: 'idle' });
      return;
    }
    if (state.phase !== 'listening') return;
    // Le blanc qui fait boucler la dernière phrase — par trames de la taille
    // de celles du micro : un fournisseur refuse un bloc trop long.
    const rate = audio.context.sampleRate;
    const silence = new Float32Array(FRAME_SIZE);
    const frames = Math.ceil((rate * TAIL_SILENCE_MS) / 1000 / FRAME_SIZE);
    for (let i = 0; i < frames; i++) channel?.sendAudioFrame(silence, rate);
    releaseAudio();
    set({ phase: 'finishing', level: 0 });
    // Même si tout est déjà au propre, une dernière phrase peut suivre : on
    // lui laisse le délai entier.
    tailTimer = setTimeout(finish, TAIL_WAIT_MS);
  }

  /** L'écran disparaît : tout relâcher, sans plus rien dire. */
  function destroy() {
    run += 1;
    releaseAudio();
    closeChannel();
  }

  return { start, stop, destroy, getState: () => state };
}
