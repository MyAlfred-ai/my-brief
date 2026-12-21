/**
 * Le panneau de l'Aide IA d'une réunion terminée — relire, après coup, tout
 * ce qu'elle a dit.
 *
 * Ce qui compte ici : le même fil que la conversation de la réunion (la
 * question au-dessus de sa réponse, le type d'une intervention spontanée),
 * dans l'ordre, chacun à son heure ; une intervention écartée le dit, les
 * autres rien ; et c'est une LECTURE — ni champ, ni réglage, ni bouton.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/aiHelpApi.js', () => ({
  fetchAiHelp: vi.fn(),
  saveAiHelpSession: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  watchAiHelp: vi.fn(),
  askAiHelp: vi.fn(),
  saveAiHelpItemState: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  searchAiHelpProjects: vi.fn(),
}));

const { uiTextData } = await import('../../config/uiText.js');
const store = await import('../../stores/aiHelp.js');
const AiHelpHistory = (await import('./AiHelpHistory.svelte')).default;

const t = uiTextData.fr.aiHelp;
const id = (char) => char.repeat(32);
const AT = ['2026-11-25T09:45:14.000Z', '2026-11-25T10:16:02.000Z', '2026-11-25T10:21:40.000Z'];
const hhmm = (iso) =>
  new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

const MEETING = {
  meetingId: 'm1',
  aiHelp: {
    items: [
      {
        id: id('a'),
        kind: 'idea',
        at: AT[0],
        title: 'Estimer les factures encore attendues',
        body: 'Pour produire une première tendance.',
      },
      {
        id: id('b'),
        kind: 'answer',
        at: AT[1],
        question: 'Fais une synthèse du rôle d’Eric',
        voice: true,
        body: 'Eric Simon dirige les opérations.',
      },
      {
        id: id('c'),
        kind: 'alert',
        at: AT[2],
        title: 'L’automatisation est renvoyée à 2027',
        body: 'La fiche la prévoit en 2026.',
      },
    ],
    states: { [id('a')]: 'dismissed', [id('c')]: 'acknowledged' },
  },
};

beforeEach(() => {
  store.resetAiHelp();
  store.aiHelp.update((s) => ({ ...s, wakeWord: 'Alfred' }));
});

describe('AiHelpHistory — relire l’Aide IA d’une réunion terminée', () => {
  it('le fil de la réunion, dans l’ordre : la question au-dessus de sa réponse, le type des autres', () => {
    const { container } = render(AiHelpHistory, { props: { meeting: MEETING } });
    const bubbles = [...container.querySelectorAll('.aidk-me, .aidk-ai')].map((node) =>
      node.classList.contains('aidk-me') ? `moi: ${node.textContent.trim()}` : 'ia',
    );
    expect(bubbles).toEqual(['ia', 'moi: Fais une synthèse du rôle d’Eric', 'ia', 'ia']);
    expect(screen.getByText('Estimer les factures encore attendues')).toBeTruthy();
    expect(screen.getByText(t.kinds.idea)).toBeTruthy();
    expect(screen.getByText(t.kinds.alert)).toBeTruthy();
    expect(screen.getByText('Eric Simon dirige les opérations.')).toBeTruthy();
    expect(
      screen.getByRole('region', { name: t.history.label.replace('{name}', 'Alfred') }),
    ).toBeTruthy();
  });

  it('chaque intervention à son heure ; seule celle qu’on a écartée le dit', () => {
    const { container } = render(AiHelpHistory, { props: { meeting: MEETING } });
    const metas = [...container.querySelectorAll('.aih-meta')].map((node) =>
      node.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(metas).toEqual([`${hhmm(AT[0])} · ${t.history.dismissed}`, hhmm(AT[1]), hhmm(AT[2])]);
  });

  it('en tête, son prénom et ce qu’on regarde — comme son panneau pendant la réunion', () => {
    render(AiHelpHistory, { props: { meeting: MEETING } });
    expect(screen.getByText('Alfred')).toBeTruthy();
    expect(screen.getByText(t.history.status)).toBeTruthy();
    // Ni interrupteur ni onglets : la réunion est finie, il n'y a rien à régler.
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('dans la zone de la réunion : « Replier » rend la main à qui l’a monté', async () => {
    const onFold = vi.fn();
    render(AiHelpHistory, { props: { meeting: MEETING, onFold } });
    await userEvent.click(screen.getByRole('button', { name: t.fold }));
    expect(onFold).toHaveBeenCalledTimes(1);
  });

  it('une lecture : ni champ, ni bouton, ni texte qui s’écrit', () => {
    const fresh = {
      ...MEETING,
      aiHelp: { items: [{ ...MEETING.aiHelp.items[0], fresh: true }], states: {} },
    };
    const { container } = render(AiHelpHistory, { props: { meeting: fresh } });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(container.querySelector('.ai-card-fresh')).toBeNull();
    expect(screen.getByText('Pour produire une première tendance.')).toBeTruthy();
  });

  it('le texte existe en français et en anglais', () => {
    expect(Object.keys(uiTextData.en.aiHelp.history)).toEqual(Object.keys(t.history));
    for (const value of Object.values(uiTextData.en.aiHelp.history)) expect(value).toBeTruthy();
  });
});
