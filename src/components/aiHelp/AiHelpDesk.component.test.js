/**
 * Le pupitre de l'Aide IA — une conversation.
 *
 * Ce qui compte ici : on y trouve le fil, quelques exemples et un champ, rien
 * d'autre ; les échanges s'empilent vers le bas, la question au-dessus de sa
 * réponse ; une question posée ici y reçoit sa réponse sans refermer le
 * pupitre. Autour du fil, ce qui se touchait mal dans la pastille du dock est
 * ici en toutes lettres : un interrupteur dans l'en-tête, trois onglets nommés
 * (Conversation, Ordre du jour, Réglages), des réglages en lignes entières.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

vi.mock('../../services/aiHelpApi.js', () => ({
  fetchAiHelp: vi.fn(),
  // Le serveur ne répond pas : l'écran garde ce que le geste vient de poser.
  saveAiHelpSession: vi.fn(async () => ({ ok: false, status: 503, data: { error: 'down' } })),
  watchAiHelp: vi.fn(),
  askAiHelp: vi.fn(),
  saveAiHelpItemState: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  searchAiHelpProjects: vi.fn(),
}));
vi.mock('../../utils/chime.js', async () => {
  const { writable } = await import('svelte/store');
  return {
    playChime: vi.fn(),
    playBell: vi.fn(),
    playAck: vi.fn(),
    playTimerMelody: vi.fn(),
    aiHelpAudioLocked: writable(false),
    armAiHelpAudio: vi.fn(),
    unlockAiHelpAudio: vi.fn(async () => true),
    readyAudioContext: vi.fn(async () => null),
  };
});

const api = await import('../../services/aiHelpApi.js');
const { uiTextData } = await import('../../config/uiText.js');
const store = await import('../../stores/aiHelp.js');
const AiHelpDesk = (await import('./AiHelpDesk.svelte')).default;

const t = uiTextData.fr.aiHelp;
const ALL = { project: true, qa: true, agenda: true, ideas: true };
const id = (char) => char.repeat(32);

/** Une réunion en cours, Aide IA allumée, avec ce qu'elle a déjà dit. */
function meeting(items = [], over = {}, props = {}) {
  store.aiHelp.update((s) => ({
    ...s,
    loaded: true,
    available: true,
    myBrain: true,
    allowed: ALL,
    domains: ALL,
    enabled: true,
    wakeWord: 'Alfred',
    meetingId: 'm1',
    items,
    pending: [],
    error: '',
    ...over,
  }));
  store.aiHelpDeskOpen.set(true);
  return render(AiHelpDesk, props);
}

beforeEach(() => {
  vi.clearAllMocks();
  store.aiHelpDeskOpen.set(false);
  store.aiHelpDeskView.set('chat');
  store.aiHelpSize.set(0);
});

describe('AiHelpDesk — une conversation', () => {
  it('vide : une invitation, des exemples, un champ — et rien d’autre', () => {
    meeting();
    expect(screen.getByText(t.chatEmpty.replaceAll('{name}', 'Alfred'))).toBeTruthy();
    for (const example of t.suggestions) {
      expect(screen.getByRole('button', { name: example })).toBeTruthy();
    }
    expect(screen.getByRole('textbox')).toBeTruthy();
    // Ni domaines, ni ordre du jour dans la conversation : ils ont leur onglet.
    expect(screen.queryByText(t.domains.project.title)).toBeNull();
    expect(screen.queryByRole('textbox', { name: t.agendaAddLabel })).toBeNull();
  });

  it('questions-réponses coupées : plus d’exemples, mais le champ reste — pour un geste', async () => {
    meeting([], { domains: { ...ALL, qa: false } });
    const name = { name: 'Alfred' };
    for (const example of t.suggestions) {
      expect(screen.queryByRole('button', { name: example })).toBeNull();
    }
    expect(screen.getByText(t.commandsOnly.replace('{name}', name.name))).toBeTruthy();
    expect(screen.getByText(t.chatEmptyCommands.replaceAll('{name}', name.name))).toBeTruthy();
    const field = screen.getByRole('textbox', {
      name: t.askLabelCommands.replace('{name}', name.name),
    });
    expect(field.placeholder).toBe(t.askPlaceholderCommands);

    api.askAiHelp.mockResolvedValue({
      ok: true,
      status: 200,
      data: { item: null, notice: '', actions: [{ type: 'close' }], reminders: [] },
    });
    await userEvent.type(field, 'Ferme ta fenêtre{Enter}');
    expect(api.askAiHelp).toHaveBeenCalledWith(
      expect.objectContaining({ meetingId: 'm1', question: 'Ferme ta fenêtre' }),
    );
  });

  it('les échanges s’empilent vers le bas : la question, puis sa réponse', () => {
    const { container } = meeting([
      {
        id: id('a'),
        kind: 'answer',
        question: 'Où en est-on ?',
        body: 'Au point 2.',
        state: 'dismissed',
      },
      {
        id: id('b'),
        kind: 'alert',
        title: 'La signature fait partie du lot 2',
        body: 'Vous venez de la retirer.',
        state: 'acknowledged',
      },
      {
        id: id('c'),
        kind: 'answer',
        question: 'Fais une synthèse',
        body: '**En bref** :\n- Budget validé.\n- Livraison fin mars.',
        state: 'open',
      },
    ]);
    const bubbles = [...container.querySelectorAll('.aidk-me, .aidk-ai')].map((node) =>
      node.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(bubbles).toEqual([
      'Où en est-on ?',
      'Au point 2.',
      // Une intervention spontanée dit son type ; une réponse, non.
      `${t.kinds.alert} La signature fait partie du lot 2 Vous venez de la retirer.`,
      'Fais une synthèse',
      // Le Markdown de la réponse est mis en forme : ni astérisques ni tirets.
      expect.stringMatching(/^En bref :\s*Budget validé\.\s*Livraison fin mars\.$/),
    ]);
    expect(container.querySelectorAll('.aidk-ai li')).toHaveLength(2);
    expect(container.querySelector('.aidk-ai strong').textContent).toBe('En bref');
  });

  it('un exemple pose la question : elle s’affiche, l’IA cherche, la réponse arrive dans le fil', async () => {
    let answer;
    api.askAiHelp.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { container } = meeting();

    await userEvent.click(screen.getByRole('button', { name: t.suggestions[0] }));
    expect(api.askAiHelp).toHaveBeenCalledWith(
      expect.objectContaining({ meetingId: 'm1', question: t.suggestions[0], voice: false }),
    );
    expect(container.querySelector('.aidk-me').textContent.trim()).toBe(t.suggestions[0]);
    expect(screen.getByText(t.thinking.replace('{name}', 'Alfred'))).toBeTruthy();

    answer({
      ok: true,
      status: 200,
      data: {
        item: {
          id: id('d'),
          kind: 'answer',
          question: t.suggestions[0],
          body: 'Budget validé.',
          state: 'open',
        },
        notice: '',
        actions: [],
        reminders: [],
      },
    });
    expect(await screen.findByText('Budget validé.')).toBeTruthy();
    // Le pupitre reste ouvert, et la réponse ne ressurgira pas sur la scène.
    expect(get(store.aiHelpDeskOpen)).toBe(true);
    expect(get(store.aiHelpOpenItems)).toEqual([]);
  });

  it('une question tapée part à l’envoi ; le champ se vide', async () => {
    api.askAiHelp.mockResolvedValue({
      ok: false,
      status: 502,
      data: { error: 'ai_help_no_answer' },
    });
    meeting();
    const field = screen.getByRole('textbox');
    await userEvent.type(field, 'Quelles actions ?{Enter}');
    expect(api.askAiHelp).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'Quelles actions ?' }),
    );
    expect(field.value).toBe('');
    // Une panne se dit dans le fil.
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('éteinte : le panneau le dit, sans onglets ni champ, et un geste la rallume', async () => {
    meeting([], { enabled: false });
    expect(screen.getByText(t.offTitle)).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: t.turnOn }));
    expect(get(store.aiHelp).enabled).toBe(true);
  });
});

describe('AiHelpDesk — l’en-tête', () => {
  it('son prénom, ce qu’elle fait, et UN interrupteur pour l’éteindre', async () => {
    meeting();
    expect(screen.getByText(t.statusListening.replace('{name}', 'Alfred'))).toBeTruthy();
    const power = screen.getByRole('switch', { name: t.setupSwitch });
    expect(power.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(power);
    expect(get(store.aiHelp).enabled).toBe(false);
    expect(screen.getByText(t.setupOff)).toBeTruthy();
  });

  it('une fonction coupée se lit dans l’en-tête, sans ouvrir les réglages', () => {
    meeting([], { domains: { ...ALL, ideas: false } });
    expect(screen.getByText(t.statusCutOne)).toBeTruthy();
  });

  it('plusieurs fonctions coupées : leur nombre ; une fonction sans droit ne compte pas', () => {
    meeting([], {
      allowed: { ...ALL, project: false },
      domains: { project: false, qa: true, agenda: false, ideas: false },
    });
    expect(screen.getByText(t.statusCutMany.replace('{count}', '2'))).toBeTruthy();
  });

  it('en fenêtre : « Fermer » ferme tout', async () => {
    meeting();
    await userEvent.click(screen.getByRole('button', { name: t.close }));
    expect(get(store.aiHelpDeskOpen)).toBe(false);
  });

  it('dans la zone de la réunion : « Replier » rend la main à qui l’a montée', async () => {
    const onFold = vi.fn();
    meeting([], {}, { embedded: true, onFold });
    expect(screen.queryByRole('button', { name: t.close })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: t.fold }));
    expect(onFold).toHaveBeenCalledTimes(1);
    // Replier n'est pas ranger : la conversation n'a rien écarté.
    expect(get(store.aiHelpDeskOpen)).toBe(true);
  });
});

describe('AiHelpDesk — trois onglets nommés', () => {
  it('Conversation, Ordre du jour, Réglages — la conversation d’abord', () => {
    meeting();
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent.trim());
    expect(tabs).toEqual([t.tabs.chat, t.tabs.agenda, t.tabs.settings]);
    expect(screen.getByRole('tab', { name: t.tabs.chat }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('sans droit à l’ordre du jour : pas d’onglet pour lui', () => {
    meeting([], { allowed: { ...ALL, agenda: false } });
    expect(screen.queryByRole('tab', { name: t.tabs.agenda })).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('« Ordre du jour » : les points, et un champ pour en ajouter', async () => {
    meeting([], {
      agendaState: [
        { label: 'Budget', state: 'done' },
        { label: 'Planning', state: 'todo' },
      ],
    });
    await userEvent.click(screen.getByRole('tab', { name: t.tabs.agenda }));
    expect(screen.getByText('Budget')).toBeTruthy();
    expect(screen.getByText('Planning')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: t.agendaAddLabel })).toBeTruthy();
    expect(
      screen.queryByRole('textbox', { name: t.askLabel.replace('{name}', 'Alfred') }),
    ).toBeNull();
  });

  it('« Ordre du jour », suivi coupé : il le dit, et où le rallumer', async () => {
    meeting([], { domains: { ...ALL, agenda: false } });
    await userEvent.click(screen.getByRole('tab', { name: t.tabs.agenda }));
    expect(screen.getByText(t.agendaOff)).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: t.agendaAddLabel })).toBeNull();
  });

  it('« Réglages » : chaque fonction est une ligne qu’on bascule, avec ce qu’elle fait', async () => {
    meeting();
    await userEvent.click(screen.getByRole('tab', { name: t.tabs.settings }));
    const ideas = screen.getByRole('button', { name: new RegExp(t.domains.ideas.title) });
    expect(ideas.getAttribute('aria-pressed')).toBe('true');
    expect(ideas.textContent).toContain(t.domains.ideas.hint.replaceAll('{name}', 'Alfred'));
    await userEvent.click(ideas);
    expect(get(store.aiHelp).domains.ideas).toBe(false);
    // L'interrupteur général n'y est pas répété : il est dans l'en-tête.
    expect(screen.getAllByRole('switch', { name: t.setupSwitch })).toHaveLength(1);
  });

  it('« Réglages » : le son se coupe d’une ligne, pour cette réunion', async () => {
    meeting([], { sound: true });
    await userEvent.click(screen.getByRole('tab', { name: t.tabs.settings }));
    const sound = screen.getByRole('switch', { name: new RegExp(t.soundTitle) });
    expect(sound.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(sound);
    expect(get(store.aiHelp).sound).toBe(false);
    expect(sound.getAttribute('aria-checked')).toBe('false');
    expect(sound.textContent).toContain(t.soundOffHint);
  });

  it('« Réglages » : la taille du texte se choisit par son nom', async () => {
    meeting();
    await userEvent.click(screen.getByRole('tab', { name: t.tabs.settings }));
    const sizes = screen.getAllByRole('radio');
    expect(sizes.map((size) => size.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(t.sizes[2]) }));
    expect(get(store.aiHelpSize)).toBe(2);
    expect(
      screen.getByRole('radio', { name: new RegExp(t.sizes[2]) }).getAttribute('aria-checked'),
    ).toBe('true');
  });
});
