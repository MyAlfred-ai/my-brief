/**
 * Éditer un tag de n'importe où — le menu du clic droit (TagMenu) et la fiche
 * en panneau latéral (TagsPanel en mode « un seul tag »), montés par
 * TagQuickEdit et pilotés par stores/tagQuickEdit.js.
 *
 * Ce qui compte : la couleur et la forme changent en un clic et s'écrivent
 * avec le corps COMPLET du tag (/tags/save n'est pas un patch) ; chaque
 * raccourci ouvre la fiche DIRECTEMENT sur ce qu'il nomme ; « Retirer de
 * cette réunion » ne détague que la réunion d'où vient le menu, et n'existe
 * pas sans elle ; la fiche du panneau est celle de « Mes tags », sans sa
 * liste, et se referme avec son tag.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { get } from 'svelte/store';

const api = {
  fetchTags: vi.fn(),
  saveTag: vi.fn(),
  saveTagContextRequest: vi.fn(),
  fetchTagLogo: vi.fn(),
  saveTagLogoRequest: vi.fn(),
  deleteTagLogoRequest: vi.fn(),
  deleteTag: vi.fn(),
  setMeetingTag: vi.fn(),
};
vi.mock('../services/tagsApi.js', () => ({
  fetchTags: (...a) => api.fetchTags(...a),
  saveTag: (...a) => api.saveTag(...a),
  saveTagContextRequest: (...a) => api.saveTagContextRequest(...a),
  fetchTagLogo: (...a) => api.fetchTagLogo(...a),
  saveTagLogoRequest: (...a) => api.saveTagLogoRequest(...a),
  deleteTagLogoRequest: (...a) => api.deleteTagLogoRequest(...a),
  deleteTag: (...a) => api.deleteTag(...a),
  setMeetingTag: (...a) => api.setMeetingTag(...a),
}));

const actionsApi = { fetchActionSettings: vi.fn(), saveActionSettings: vi.fn() };
vi.mock('../services/actionsApi.js', () => ({
  fetchActionSettings: (...a) => actionsApi.fetchActionSettings(...a),
  saveActionSettings: (...a) => actionsApi.saveActionSettings(...a),
  fetchStorageDrives: vi.fn(),
  fetchStorageFolders: vi.fn(),
  fetchStoragePath: vi.fn(),
  createStorageFolder: vi.fn(),
}));

const connectApi = { fetchConnectStatus: vi.fn() };
vi.mock('../services/connectApi.js', () => ({
  fetchConnectStatus: (...a) => connectApi.fetchConnectStatus(...a),
}));

const TagQuickEdit = (await import('./TagQuickEdit.svelte')).default;
const { tags, tagsMax, tagColors, tagShapes, tagLogos } = await import('../stores/tags.js');
const { historyItems } = await import('../stores/history.js');
const { resetActionSettings } = await import('../stores/actionSettings.js');
const { tagFiche, tagMenu, openTagMenu, openTagFiche, closeTagFiche, closeTagMenu } =
  await import('../stores/tagQuickEdit.js');
const { historyTagFilter } = await import('../stores/historyTagFilter.js');

const ok = (data) => ({ ok: true, status: 200, data });

const ATLAS = {
  id: 't-atlas',
  label: 'Projet Atlas',
  color: 'teal',
  shape: 'hexagon',
  context: 'Rénovation du siège. Sigles : PAC = pompe à chaleur.',
};
const DURAND = { id: 't-durand', label: 'Client Durand', color: 'red' };
const COLORS = ['slate', 'red', 'teal', 'blue', 'blue-stripes'];
const SHAPES = ['circle', 'square', 'hexagon'];

/** Un clic droit factice, au point (120, 80). */
function rightClick() {
  return {
    clientX: 120,
    clientY: 80,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
}

beforeEach(() => {
  localStorage.clear();
  for (const fn of [...Object.values(api), ...Object.values(actionsApi)]) fn.mockReset();
  connectApi.fetchConnectStatus.mockReset();
  // Le panneau recharge le catalogue en s'ouvrant : il doit retrouver les mêmes tags.
  api.fetchTags.mockImplementation(async () =>
    ok({ tags: get(tags), colors: COLORS, shapes: SHAPES, max: 20 }),
  );
  api.saveTag.mockImplementation(async (body) => ok({ tag: body }));
  api.setMeetingTag.mockResolvedValue(ok({}));
  actionsApi.fetchActionSettings.mockResolvedValue(ok({ settings: {}, ceiling: {}, limits: {} }));
  connectApi.fetchConnectStatus.mockResolvedValue(ok({ provider: null }));
  tags.set([ATLAS, DURAND]);
  tagColors.set(COLORS);
  tagShapes.set(SHAPES);
  tagLogos.set(new Map());
  tagsMax.set(20);
  historyItems.set([
    { meetingId: 'm-1', title: 'Point chantier', tagId: 't-atlas' },
    { meetingId: 'm-2', title: 'OPR lot CVC', tagId: 't-atlas' },
  ]);
  historyTagFilter.set('');
  closeTagFiche();
  closeTagMenu();
  resetActionSettings();
});

const menu = () => screen.getByRole('dialog', { name: 'Tag « Projet Atlas »' });
const drawer = () => screen.queryByRole('dialog', { name: 'Fiche du tag' });

describe('stores/tagQuickEdit — ouvrir', () => {
  it('le clic droit annule le menu du navigateur et ne remonte pas à la ligne', () => {
    const event = rightClick();
    openTagMenu(event, 't-atlas', 'm-1');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(get(tagMenu)).toEqual({ tagId: 't-atlas', meetingId: 'm-1', x: 120, y: 80 });
  });

  it('au clavier (sans coordonnées), le menu s’ancre sous l’élément', () => {
    const currentTarget = { getBoundingClientRect: () => ({ left: 30, bottom: 50 }) };
    openTagMenu(
      { clientX: 0, clientY: 0, currentTarget, preventDefault() {}, stopPropagation() {} },
      't-atlas',
    );
    expect(get(tagMenu)).toMatchObject({ x: 30, y: 54, meetingId: null });
  });

  it('ouvrir la fiche referme le menu, et chaque ouverture est nouvelle', () => {
    openTagMenu(rightClick(), 't-atlas');
    openTagFiche('t-atlas', 'context');
    const first = get(tagFiche);
    openTagFiche('t-atlas', 'context');
    expect(get(tagMenu)).toBeNull();
    expect(get(tagFiche).seq).toBeGreaterThan(first.seq);
  });
});

describe('TagMenu — couleur et forme en un clic', () => {
  it('une teinte s’écrit avec le corps complet du tag, et le menu reste ouvert', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas', 'm-1');
    await userEvent.click(await screen.findByRole('radio', { name: 'Rouge' }));
    expect(api.saveTag).toHaveBeenCalledWith({
      id: 't-atlas',
      label: 'Projet Atlas',
      color: 'red',
      shape: 'hexagon',
    });
    expect(menu()).toBeTruthy();
  });

  it('ne propose que les teintes unies — les motifs restent au formulaire', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await screen.findByRole('radio', { name: 'Rouge' });
    expect(screen.queryByRole('radio', { name: 'Bleu rayé' })).toBeNull();
  });

  it('la forme choisie garde la couleur', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await userEvent.click(await screen.findByRole('radio', { name: 'Carré' }));
    expect(api.saveTag).toHaveBeenCalledWith(
      expect.objectContaining({ color: 'teal', shape: 'square' }),
    );
  });

  it('dit combien de conversations portent le tag, et la longueur de son contexte', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    const m = await screen.findByRole('dialog', { name: 'Tag « Projet Atlas »' });
    expect(within(m).getByText('2 conversations')).toBeTruthy();
    expect(within(m).getByText(`${ATLAS.context.length} car.`)).toBeTruthy();
  });
});

describe('TagMenu — raccourcis', () => {
  it('« Que doit savoir l’IA ? » ouvre la fiche, le curseur dans le contexte', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await userEvent.click(await screen.findByRole('menuitem', { name: /Que doit savoir l’IA/ }));
    await waitFor(() => expect(drawer()).toBeTruthy());
    expect(screen.queryByRole('dialog', { name: 'Tag « Projet Atlas »' })).toBeNull();
    await waitFor(() => expect(document.activeElement?.tagName).toBe('TEXTAREA'));
    expect(document.activeElement.value).toBe(ATLAS.context);
  });

  it('« Renommer » ouvre la fiche avec le nom en saisie', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Renommer' }));
    const name = await screen.findByRole('textbox', { name: 'Nom' });
    expect(name.value).toBe('Projet Atlas');
  });

  it('« Voir ses conversations » filtre « Mes réunions » sur le tag et ouvre la colonne', async () => {
    const { sidebarOpen } = await import('../stores/sidebar.js');
    sidebarOpen.set(false);
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await userEvent.click(await screen.findByRole('menuitem', { name: /Voir ses conversations/ }));
    expect(get(historyTagFilter)).toBe('t-atlas');
    expect(get(sidebarOpen)).toBe(true);
    expect(get(tagMenu)).toBeNull();
  });

  it('« Retirer de cette réunion » détague la réunion d’où vient le menu', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas', 'm-2');
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Retirer de cette réunion' }),
    );
    expect(api.setMeetingTag).toHaveBeenCalledWith('m-2', null);
    expect(get(historyItems).find((it) => it.meetingId === 'm-2').tagId).toBeNull();
  });

  it('sans réunion d’origine (filtre), rien à retirer', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await screen.findByRole('menuitem', { name: 'Renommer' });
    expect(screen.queryByRole('menuitem', { name: 'Retirer de cette réunion' })).toBeNull();
  });

  it('Échap et un appui hors du menu le referment', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await screen.findByRole('menuitem', { name: 'Renommer' });
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(get(tagMenu)).toBeNull();

    openTagMenu(rightClick(), 't-atlas');
    await screen.findByRole('menuitem', { name: 'Renommer' });
    await fireEvent.pointerDown(document.body);
    expect(get(tagMenu)).toBeNull();
  });
});

describe('La fiche en panneau', () => {
  it('montre la fiche du tag seule — ni liste, ni création', async () => {
    render(TagQuickEdit);
    openTagFiche('t-atlas');
    expect(await screen.findByRole('heading', { name: 'Projet Atlas' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Mes tags' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nouveau tag' })).toBeNull();
    expect(screen.queryByText('Client Durand')).toBeNull();
  });

  it('la croix la referme', async () => {
    render(TagQuickEdit);
    openTagFiche('t-atlas');
    await userEvent.click(await screen.findByRole('button', { name: 'Fermer la fiche' }));
    expect(get(tagFiche)).toBeNull();
  });

  it('se referme quand son tag disparaît du catalogue', async () => {
    render(TagQuickEdit);
    openTagFiche('t-atlas');
    await screen.findByRole('heading', { name: 'Projet Atlas' });
    tags.set([DURAND]);
    await waitFor(() => expect(get(tagFiche)).toBeNull());
  });

  it('« Motifs et couleur libre… » du menu ouvre le formulaire complet', async () => {
    render(TagQuickEdit);
    openTagMenu(rightClick(), 't-atlas');
    await userEvent.click(await screen.findByRole('button', { name: 'Motifs et couleur libre…' }));
    expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeTruthy();
  });
});
