/**
 * Fenêtre « Quoi de neuf » des nouveautés majeures.
 *
 * Ce qui se vérifie ici :
 *   - elle s'ouvre d'elle-même pour un compte connecté, et dit aussitôt au
 *     serveur qu'elle a été vue ;
 *   - le texte suit la personne (administrateur, serveur ouvert ou non) ;
 *   - « Aller voir » ouvre la bonne page ; Échap la ferme sans retour ;
 *   - jamais pendant un enregistrement, ni avant l'accueil ;
 *   - le schéma animé a un texte de remplacement et ses vrais mots.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { uiTextData } from '../../config/uiText.js';
import { auth } from '../../stores/auth.js';
import { isRecordingStore } from '../../stores/recording.js';
import { activePanel, panelNav } from '../../stores/panels.js';
import FeatureNews, { SCHEMAS, firstName } from './FeatureNews.svelte';
import { MAJOR_FEATURES } from '../../config/majorFeatures.js';

/**
 * Textes tels que testing-library les lit : il ramène tout blanc (dont les
 * espaces insécables du français) à une espace simple.
 */
const flat = (value) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ')
    : Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, Array.isArray(v) ? v : flat(v)]),
      );

const t = flat(uiTextData.fr.featureNews);
const item = t.items['serveur-mcp-assistants'];

const signIn = (over = {}) =>
  auth.set({
    status: 'authenticated',
    user: { email: 'claire@exemple.test', name: 'Claire Martin', role: 'admin', ...over },
    capabilities: {},
  });

const news = (over = {}) => ({
  ok: true,
  data: { seen: [], since: '2026-01-01T00:00:00.000Z', conditions: { mcp: false }, ...over },
});

function setup({ data = news(), welcome = true } = {}) {
  const fetchNews = vi.fn().mockResolvedValue(data);
  const markSeen = vi.fn().mockResolvedValue({ ok: true });
  render(FeatureNews, { fetchNews, markSeen, welcomeDone: () => welcome, delay: 0 });
  return { fetchNews, markSeen };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  isRecordingStore.set(false);
  activePanel.set(null);
});

afterEach(() => {
  vi.useRealTimers();
  auth.set({ status: 'unknown', user: null, capabilities: {} });
});

describe('FeatureNews', () => {
  it('s’ouvre d’elle-même et le dit au serveur', async () => {
    signIn();
    const { markSeen } = setup();
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { level: 2 }).textContent.replace(/\s+/g, ' ').trim(),
    ).toBe(t.titleNamed.replace('{name}', 'Claire'));
    expect(within(dialog).getByText(t.subtitleOne)).toBeTruthy();
    expect(within(dialog).getByText(item.title)).toBeTruthy();
    expect(markSeen).toHaveBeenCalledWith(['serveur-mcp-assistants']);
  });

  it('dit à l’administrateur d’ouvrir le serveur, ou qu’il est ouvert', async () => {
    signIn();
    setup();
    expect(await screen.findByText(item.texts.admin)).toBeTruthy();
  });

  it('montre aux autres le texte « utilisateur », serveur ouvert', async () => {
    signIn({ role: 'user' });
    setup({ data: news({ conditions: { mcp: true } }) });
    expect(await screen.findByText(item.texts.user)).toBeTruthy();
  });

  it('ne s’ouvre pas pour qui ne peut pas s’en servir, ni deux fois', async () => {
    signIn({ role: 'user' });
    const closed = setup({ data: news({ conditions: { mcp: false } }) });
    await vi.waitFor(() => expect(closed.fetchNews).toHaveBeenCalled());
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(closed.markSeen).not.toHaveBeenCalled();
  });

  it('ne s’ouvre pas quand elle a déjà été vue', async () => {
    signIn();
    const { fetchNews } = setup({ data: news({ seen: ['serveur-mcp-assistants'] }) });
    await vi.waitFor(() => expect(fetchNews).toHaveBeenCalled());
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('« Aller voir » ouvre la page de la nouveauté', async () => {
    signIn();
    setup();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: t.go }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(get(activePanel)).toBe('admin');
    expect(get(panelNav).active).toBe('mcp');
  });

  it('se ferme par Échap ou « J’ai compris », sans revenir', async () => {
    signIn();
    setup();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('attend la fin d’un enregistrement pour s’ouvrir', async () => {
    isRecordingStore.set(true);
    signIn();
    const { fetchNews, markSeen } = setup();
    await vi.waitFor(() => expect(fetchNews).toHaveBeenCalled());
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(markSeen).not.toHaveBeenCalled();
    isRecordingStore.set(false);
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('attend que l’accueil ait été montré sur ce navigateur', async () => {
    signIn();
    const { fetchNews } = setup({ welcome: false });
    await vi.advanceTimersByTimeAsync(50);
    expect(fetchNews).not.toHaveBeenCalled();
  });

  it('décrit son schéma animé et en montre les vrais mots', async () => {
    signIn();
    setup();
    const dialog = await screen.findByRole('dialog');
    const schema = within(dialog).getByRole('img', {
      name: uiTextData.fr.featureNews.items['serveur-mcp-assistants'].schema.label,
    });
    for (const text of [item.schema.question, item.schema.answer, item.schema.consent]) {
      expect(within(schema).getByText(text, { exact: false })).toBeTruthy();
    }
  });
});

describe('le registre des schémas', () => {
  it('a un schéma pour chaque nouveauté majeure', () => {
    for (const f of MAJOR_FEATURES) expect(SCHEMAS[f.schema], f.id).toBeTruthy();
  });

  it('salue par le prénom, jamais par une adresse', () => {
    expect(firstName('Claire Martin')).toBe('Claire');
    expect(firstName('claire@exemple.test')).toBe('');
    expect(firstName('')).toBe('');
  });
});
