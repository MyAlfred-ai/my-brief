/**
 * « Mes réunions » — la liste affichée est FILTRÉE, et c'est tout l'enjeu.
 *
 * L'historique de la colonne de gauche a longtemps renvoyé à App un INDEX
 * calculé sur sa liste filtrée, qu'App réindexait sur la liste COMPLÈTE : une
 * recherche active suffisait à ouvrir — et surtout à supprimer — une autre
 * réunion que celle cliquée. Contrat gardé depuis, par la page « Mes
 * réunions » (2026-12-13) puis par la liste revenue dans la colonne
 * (2026-12-15) : tout geste désigne un meetingId, jamais une position. S'y
 * ajoutent l'état de chaque réunion, le menu des tags et la recherche dans ce
 * qui a été dit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { tick } from 'svelte';
import { render, screen, within, fireEvent } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';

// Le sélecteur de tag écrit vraiment : on coupe le transport.
const setMeetingTagMock = vi.fn(async () => ({ ok: true, status: 200, data: { ok: true } }));
vi.mock('../services/tagsApi.js', () => ({
  fetchTags: vi.fn(async () => ({ ok: true, status: 200, data: { tags: [] } })),
  saveTag: vi.fn(),
  deleteTag: vi.fn(),
  setMeetingTag: (...a) => setMeetingTagMock(...a),
}));

// Recherche dans les transcriptions et comptes rendus : réponse scriptée.
const searchMock = vi.fn(async () => ({ ok: true, status: 200, data: { results: [] } }));
vi.mock('../services/meetingsApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  searchMeetingContent: (...a) => searchMock(...a),
}));

// Renommer écrit au serveur : coupé.
const postMock = vi.fn(async () => ({ ok: true, status: 200, data: { ok: true } }));
vi.mock('../services/apiClient.js', async (importOriginal) => ({
  ...(await importOriginal()),
  post: (...a) => postMock(...a),
}));

const SidebarMeetings = (await import('./SidebarMeetings.svelte')).default;
const { historyItems, isLoadingHistory, selectedMeetingId, pendingMeetingDelete } =
  await import('../stores/history.js');
const { isRecordingStore, isPausedStore, liveMeetingIdStore } =
  await import('../stores/recording.js');
const { tags, tagColors } = await import('../stores/tags.js');
const { historyTagFilter } = await import('../stores/historyTagFilter.js');
const { summaryGenerations, beginSummaryGeneration, endSummaryGeneration } =
  await import('../stores/summaryGeneration.js');
const { get } = await import('svelte/store');
const { tagFiche, tagMenu, closeTagFiche, closeTagMenu } =
  await import('../stores/tagQuickEdit.js');

/**
 * « Client Dupont » est en 2e position de la liste complète et en 1re de la
 * liste filtrée par « client » : tout l'écart que l'ancien code confondait.
 */
const MEETINGS = [
  { meetingId: 'm-1', title: 'Point produit', weekLabel: 'Cette semaine', date: '01/08' },
  { meetingId: 'm-2', title: 'Client Dupont', weekLabel: 'Cette semaine', date: '02/08' },
  { meetingId: 'm-3', title: 'Rétro sprint', weekLabel: 'Cette semaine', date: '03/08' },
];
const TAG_CLIENT = { id: 'tag-client', label: 'Client X', color: 'red' };
const TAG_INTERNE = { id: 'tag-interne', label: 'Interne', color: 'blue' };

function setup(props = {}) {
  const onOpen = vi.fn();
  render(SidebarMeetings, { props: { onOpen, ...props } });
  return { onOpen };
}

const rowOf = (title) => screen.getByText(title).closest('.sm-row');
const searchBox = () => screen.getByRole('searchbox', { name: /Rechercher/ });
const tagButton = () => screen.getByRole('button', { name: /^Filtrer par tag/ });
/** Le menu des tags, ouvert : l'entrée qui porte ce libellé. */
async function tagOption(label) {
  if (tagButton().getAttribute('aria-expanded') !== 'true') await userEvent.click(tagButton());
  return screen
    .getAllByRole('menuitemradio')
    .find((el) => el.querySelector('.sm-tagopt-label').textContent.trim() === label);
}
async function pickTag(label) {
  await userEvent.click(await tagOption(label));
}

async function openMenuOf(title) {
  await userEvent.pointer({ keys: '[MouseRight]', target: rowOf(title) });
}

beforeEach(() => {
  localStorage.clear();
  setMeetingTagMock.mockClear();
  searchMock.mockClear();
  postMock.mockClear();
  historyItems.set(MEETINGS);
  isLoadingHistory.set(false);
  selectedMeetingId.set(null);
  pendingMeetingDelete.set(null);
  historyTagFilter.set('');
  tags.set([]);
  tagColors.set(['slate', 'red', 'blue']);
  isRecordingStore.set(false);
  isPausedStore.set(false);
  liveMeetingIdStore.set(null);
  summaryGenerations.set([]);
  closeTagFiche();
  closeTagMenu();
});

describe('Mes réunions — identité des réunions', () => {
  it('ouvre la réunion cliquée par son meetingId', async () => {
    const { onOpen } = setup();
    await userEvent.click(screen.getByRole('button', { name: /Client Dupont/ }));
    expect(onOpen).toHaveBeenCalledWith('m-2');
  });

  it('le bon meetingId AVEC une recherche active — la régression historique', async () => {
    const { onOpen } = setup();
    await userEvent.type(searchBox(), 'client');
    expect(screen.queryByText('Point produit')).toBeNull();
    await userEvent.click(screen.getByText('Client Dupont'));
    expect(onOpen).toHaveBeenCalledWith('m-2');
    expect(onOpen).not.toHaveBeenCalledWith(0);
  });

  it('« Supprimer » demande la confirmation pour la réunion visée, filtre actif compris', async () => {
    setup();
    await userEvent.type(searchBox(), 'rétro');
    await openMenuOf('Rétro sprint');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }));
    expect(get(pendingMeetingDelete)).toBe('m-3');
  });

  it('le bouton ⋯ ouvre le même menu que le clic droit', async () => {
    setup();
    await userEvent.click(within(rowOf('Point produit')).getByRole('button', { name: /menu/i }));
    expect(document.querySelector('.ctx-menu')).not.toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Renommer' })).toBeTruthy();
  });

  it('surligne la réunion ouverte par son id, pas par sa position', async () => {
    selectedMeetingId.set('m-3');
    setup();
    await userEvent.type(searchBox(), 'r');
    const open = document.querySelectorAll('.sm-row-open');
    expect(open).toHaveLength(1);
    expect(open[0].textContent).toContain('Rétro sprint');
    expect(open[0].querySelector('[aria-current="page"]')).not.toBeNull();
  });

  it('renommer réécrit le titre de la bonne réunion', async () => {
    setup();
    await openMenuOf('Client Dupont');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Renommer' }));
    const input = screen.getByRole('textbox', { name: 'Renommer' });
    await userEvent.clear(input);
    await userEvent.type(input, 'Client Dupont — devis{Enter}');
    expect(postMock).toHaveBeenCalledWith('/history/rename', {
      meetingId: 'm-2',
      title: 'Client Dupont — devis',
    });
    expect(screen.getByText('Client Dupont — devis')).toBeTruthy();
  });
});

describe('Mes réunions — tags', () => {
  const taggedHistory = () => [
    { ...MEETINGS[0], tagId: 'tag-client' },
    { ...MEETINGS[1], tagId: 'tag-interne' },
    MEETINGS[2], // sans tag
  ];

  it('le menu des tags n’apparaît pas tant qu’aucun tag n’existe', () => {
    setup();
    expect(screen.queryByRole('button', { name: /^Filtrer par tag/ })).toBeNull();
  });

  it('choisir un tag ne laisse que ses réunions ; « Tous les tags » les rend toutes', async () => {
    tags.set([TAG_CLIENT, TAG_INTERNE]);
    historyItems.set(taggedHistory());
    setup();
    await pickTag('Client X');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(tagButton().getAttribute('aria-label')).toBe('Filtrer par tag : Client X');
    expect(screen.getByText('Point produit')).toBeTruthy();
    expect(screen.queryByText('Client Dupont')).toBeNull();
    expect((await tagOption('Client X')).getAttribute('aria-checked')).toBe('true');
    await pickTag('Tous les tags');
    expect(screen.getByText('Rétro sprint')).toBeTruthy();
  });

  it('« Sans tag » ne laisse que les réunions non rangées', async () => {
    tags.set([TAG_CLIENT, TAG_INTERNE]);
    historyItems.set(taggedHistory());
    setup();
    await pickTag('Sans tag');
    expect(screen.getByText('Rétro sprint')).toBeTruthy();
    expect(screen.queryByText('Point produit')).toBeNull();
  });

  it('chaque entrée du menu annonce combien de réunions elle laisserait', async () => {
    tags.set([TAG_CLIENT, TAG_INTERNE]);
    historyItems.set(taggedHistory());
    setup();
    expect((await tagOption('Tous les tags')).querySelector('.sm-n').textContent).toBe('3');
    expect((await tagOption('Client X')).querySelector('.sm-n').textContent).toBe('1');
    expect((await tagOption('Sans tag')).querySelector('.sm-n').textContent).toBe('1');
  });

  it('Échap et un clic ailleurs referment le menu des tags', async () => {
    tags.set([TAG_CLIENT]);
    setup();
    await userEvent.click(tagButton());
    expect(screen.getByRole('menu')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await userEvent.click(tagButton());
    await userEvent.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('le filtre est persisté, et se combine avec la recherche', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([
      { ...MEETINGS[0], tagId: 'tag-client' },
      { ...MEETINGS[2], tagId: 'tag-client' },
    ]);
    setup();
    await pickTag('Client X');
    expect(localStorage.getItem('mybrief_tag_filter')).toBe('tag-client');
    await userEvent.type(searchBox(), 'rétro');
    expect(screen.getByText('Rétro sprint')).toBeTruthy();
    expect(screen.queryByText('Point produit')).toBeNull();
  });

  it('un filtre persisté sur un tag disparu se comporte comme « toutes »', () => {
    localStorage.setItem('mybrief_tag_filter', 'tag-supprime');
    historyTagFilter.set('tag-supprime');
    tags.set([TAG_CLIENT]);
    historyItems.set(taggedHistory());
    setup();
    expect(screen.getByText('Point produit')).toBeTruthy();
    expect(screen.getByText('Rétro sprint')).toBeTruthy();
  });

  it('un filtre de tag dit ce qu’il cache, et « Tout afficher » rend la liste', async () => {
    // Persisté, il peut tronquer la liste des jours plus tard, sans geste
    // récent qui l'explique : il ne doit pas rester invisible.
    historyTagFilter.set('tag-client');
    tags.set([TAG_CLIENT]);
    historyItems.set([{ ...MEETINGS[0], tagId: 'tag-client' }, MEETINGS[1], MEETINGS[2]]);
    setup();
    expect(document.querySelector('.sm-hidden').textContent).toContain(
      '2 réunions masquées par le filtre',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tout afficher' }));
    expect(screen.getByText('Client Dupont')).toBeTruthy();
    expect(document.querySelector('.sm-hidden')).toBeNull();
  });

  it('« Voir ses conversations » (menu d’un tag) pose le filtre de la liste', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set(taggedHistory());
    setup();
    historyTagFilter.set('tag-client');
    await tick();
    expect(screen.queryByText('Client Dupont')).toBeNull();
    expect(screen.getByText('Point produit')).toBeTruthy();
  });

  it('le tag d’une ligne : un point sur le fil, son nom dans le détail ; un clic ouvre la réunion', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([{ ...MEETINGS[0], tagId: 'tag-client' }, MEETINGS[1]]);
    const { onOpen } = setup();
    const row = rowOf('Point produit');
    expect(row.querySelector('.sm-rail .tag-chip-compact')).not.toBeNull();
    // Plus de pastille pleine par ligne : elle pesait plus que le titre.
    expect(row.querySelector('.tag-label')).toBeNull();
    expect(row.querySelector('.sm-meta').textContent).toContain('Client X');
    expect(rowOf('Client Dupont').querySelector('.sm-rail .sm-notag')).not.toBeNull();
    await userEvent.click(row.querySelector('.sm-meta'));
    expect(onOpen).toHaveBeenCalledWith('m-1');
  });

  it('clic droit sur un tag du menu : le menu du TAG', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([{ ...MEETINGS[0], tagId: 'tag-client' }]);
    setup();
    await userEvent.pointer({ keys: '[MouseRight]', target: await tagOption('Client X') });
    expect(get(tagMenu)).toMatchObject({ tagId: 'tag-client', meetingId: null });
    expect(document.querySelector('.ctx-menu')).toBeNull();
  });

  it('le menu range la réunion visée, même avec une recherche active', async () => {
    tags.set([TAG_CLIENT, TAG_INTERNE]);
    setup();
    await userEvent.type(searchBox(), 'client');
    await openMenuOf('Client Dupont');
    await userEvent.click(screen.getByRole('menuitem', { name: /^Tag/ }));
    const menu = document.querySelector('.ctx-menu');
    await userEvent.click(
      [...menu.querySelectorAll('.tp-item')].find((el) => el.textContent.trim() === 'Interne'),
    );
    expect(setMeetingTagMock).toHaveBeenCalledWith('m-2', 'tag-interne');
  });

  it('le menu d’une réunion taguée propose « Modifier « Client X »… »', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([{ ...MEETINGS[0], tagId: 'tag-client' }, MEETINGS[1]]);
    setup();
    await openMenuOf('Point produit');
    await userEvent.click(screen.getByRole('menuitem', { name: /Modifier « Client X »…/ }));
    expect(get(tagFiche)).toMatchObject({ tagId: 'tag-client' });
    await openMenuOf('Client Dupont');
    expect(screen.queryByRole('menuitem', { name: /^Modifier « / })).toBeNull();
  });

  it('une réunion sans tag : rien sur sa ligne, « Tag » dans son menu', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([MEETINGS[1]]);
    setup();
    expect(rowOf('Client Dupont').querySelector('.tag-dot')).toBeNull();
    await openMenuOf('Client Dupont');
    expect(screen.getByRole('menuitem', { name: /^Tag/ })).toBeTruthy();
  });
});

describe('Mes réunions — état de chaque réunion', () => {
  const SENT = { email: { at: new Date(2026, 10, 27, 14, 32).toISOString(), to: ['a@b.c'] } };
  const WITH_STATES = () => [
    MEETINGS[0], // à rédiger
    { ...MEETINGS[1], versions: [{ id: 'v1' }] }, // prêt
    { ...MEETINGS[2], versions: [{ id: 'v2' }], delivery: SENT }, // envoyé
  ];

  it('seul « À rédiger » s’écrit ; un compte rendu prêt ne dit rien, un envoyé montre ses témoins', () => {
    historyItems.set(WITH_STATES());
    setup();
    expect(rowOf('Point produit').querySelector('.sm-state').textContent).toBe('À rédiger');
    // « Prêt à envoyer » n'est pas une alerte : pour qui n'envoie pas depuis
    // MyBrief, il restait écrit sur chaque ligne, pour toujours.
    expect(rowOf('Client Dupont').querySelector('.sm-state')).toBeNull();
    expect(rowOf('Client Dupont').textContent).not.toContain('Prêt à envoyer');
    expect(rowOf('Rétro sprint').querySelector('.sm-state')).toBeNull();
    expect(rowOf('Rétro sprint').querySelectorAll('.di')).toHaveLength(1);
  });

  it('le menu ⋯ d’une réunion envoyée commence par le détail des envois', async () => {
    historyItems.set(WITH_STATES());
    setup();
    await openMenuOf('Rétro sprint');
    expect(document.querySelector('.ctx-menu .ctx-delivery')).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    await openMenuOf('Client Dupont');
    expect(document.querySelector('.ctx-menu .ctx-delivery')).toBeNull();
  });

  it('la réunion qui enregistre dit « En cours », pause comprise, et plus après l’arrêt', async () => {
    setup();
    liveMeetingIdStore.set('m-2');
    isRecordingStore.set(true);
    await tick();
    const isLive = (title) => !!rowOf(title).querySelector('.sm-live');
    expect(isLive('Client Dupont')).toBe(true);
    expect(isLive('Point produit')).toBe(false);
    isRecordingStore.set(false);
    isPausedStore.set(true);
    await tick();
    expect(isLive('Client Dupont')).toBe(true);
    isPausedStore.set(false);
    await tick();
    // L'identifiant traîne le temps de la clôture : c'est l'état qui fait foi.
    expect(isLive('Client Dupont')).toBe(false);
  });

  it('le compte rendu qui s’écrit se dit sur sa ligne, et elle seule', async () => {
    const { onOpen } = setup();
    beginSummaryGeneration('m-2', { id: 'v-pending' });
    await tick();
    const isWriting = (title) => !!rowOf(title).querySelector('.sm-writing');
    expect(isWriting('Client Dupont')).toBe(true);
    expect(isWriting('Point produit')).toBe(false);
    // La ligne reste ouvrable pendant la rédaction.
    await userEvent.click(screen.getByText('Client Dupont'));
    expect(onOpen).toHaveBeenCalledWith('m-2');
    endSummaryGeneration('v-pending');
    await tick();
    expect(isWriting('Client Dupont')).toBe(false);
  });

  it('étincelle sur la ligne dont le serveur rédige le titre', () => {
    historyItems.set([{ ...MEETINGS[0], titlePending: true }, MEETINGS[1]]);
    setup();
    expect(rowOf('Point produit').querySelector('.sm-naming')).not.toBeNull();
    expect(rowOf('Client Dupont').querySelector('.sm-naming')).toBeNull();
  });
});

describe('Mes réunions — le fil', () => {
  const today = new Date();
  /** Il y a `daysAgo` jours au calendrier, à l'heure dite. */
  const at = (daysAgo, h, m) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, h, m).toISOString();
  const when = (title) => rowOf(title).querySelector('.sm-when').textContent.trim();

  it('aujourd’hui et hier ont leur groupe et l’heure en marge ; plus tôt, le jour', () => {
    historyItems.set([
      { meetingId: 'd-1', title: 'Du matin', lastConnecion: at(0, 9, 5) },
      { meetingId: 'd-2', title: 'De la veille', lastConnecion: at(1, 15, 10) },
      { meetingId: 'd-3', title: 'Ancienne', lastConnecion: at(40, 10, 0) },
    ]);
    setup();
    const heads = [...document.querySelectorAll('.sm-group')].map((el) => el.textContent);
    expect(heads.slice(0, 2)).toEqual(['Aujourd’hui', 'Hier']);
    expect(heads).toHaveLength(3);
    expect(when('Du matin')).toBe('09:05');
    expect(when('De la veille')).toBe('15:10');
    expect(when('Ancienne')).toMatch(/^\d{1,2} \S+$/);
  });

  it('la durée s’écrit dans le détail, après le tag', () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([
      { ...MEETINGS[0], tagId: 'tag-client', meetingDuration: 1800 },
      { ...MEETINGS[1], meetingDuration: 3900 },
      MEETINGS[2],
    ]);
    setup();
    const meta = (title) => rowOf(title).querySelector('.sm-meta')?.textContent.trim();
    expect(meta('Point produit')).toBe('Client X · 30 min');
    expect(meta('Client Dupont')).toBe('1 h 05');
    // Ni tag, ni durée, ni état : la ligne de détail reste, vide — toutes les
    // lignes ont la même hauteur, le fil garde son pas.
    expect(rowOf('Rétro sprint').querySelector('.sm-sub')).not.toBeNull();
    expect(meta('Rétro sprint')).toBe('');
  });

  it('une réunion sans titre : « Réunion sans titre », son heure dans le détail', () => {
    historyItems.set([
      {
        meetingId: 'u-1',
        title: 'Réunion 05-11-2026 14:02',
        untitled: true,
        lastConnecion: at(40, 14, 2),
        meetingDuration: 3120,
      },
    ]);
    setup();
    const row = rowOf('Réunion sans titre');
    expect(row.querySelector('.sm-name-none')).not.toBeNull();
    // La date n'est plus dite deux fois.
    expect(row.textContent).not.toContain('05-11-2026');
    expect(row.querySelector('.sm-meta').textContent.trim()).toBe('14:02 · 52 min');
  });

  it('le fil relie les réunions d’un groupe, sans dépasser la première ni la dernière', () => {
    setup();
    const marks = (title) => [...rowOf(title).classList].filter((c) => /first|last/.test(c));
    expect(marks('Point produit')).toEqual(['sm-row-first']);
    expect(marks('Client Dupont')).toEqual([]);
    expect(marks('Rétro sprint')).toEqual(['sm-row-last']);
  });

  it('un seul champ : la recherche, et le filtre de tag dedans', async () => {
    tags.set([TAG_CLIENT]);
    historyItems.set([{ ...MEETINGS[0], tagId: 'tag-client' }, MEETINGS[1]]);
    setup();
    expect(searchBox().closest('.sm-field').contains(tagButton())).toBe(true);
    const filterName = () => tagButton().querySelector('.sm-tagbtn-label').textContent.trim();
    expect(filterName()).toBe('Tags');
    await pickTag('Client X');
    // Le filtre actif s'écrit dans le champ : il dit pourquoi la liste est courte.
    expect(filterName()).toBe('Client X');
    expect(tagButton().querySelector('.tag-chip-compact')).not.toBeNull();
  });
});

describe('Mes réunions — recherche dans ce qui a été dit', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function typeQuery(value) {
    await fireEvent.input(searchBox(), { target: { value } });
    await vi.advanceTimersByTimeAsync(400);
    await tick();
  }

  it('une réunion trouvée dans sa transcription reste, avec l’extrait marqué', async () => {
    searchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        results: [
          {
            meetingId: 'm-3',
            source: 'transcription',
            excerpt: { text: '… le budget de mars …', start: 5, length: 6 },
          },
        ],
      },
    });
    setup();
    await typeQuery('budget');
    expect(searchMock).toHaveBeenCalledWith('budget');
    expect(screen.queryByText('Point produit')).toBeNull();
    const row = rowOf('Rétro sprint');
    expect(row.querySelector('.sm-excerpt mark').textContent).toBe('budget');
    expect(row.querySelector('.sm-excerpt').textContent).toContain('Dans la transcription');
  });

  it('une seule lettre ne part pas au serveur', async () => {
    setup();
    await typeQuery('b');
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('serveur injoignable : la recherche par titre reste, la liste le dit', async () => {
    searchMock.mockResolvedValueOnce({ ok: false, status: 0, data: null });
    setup();
    await typeQuery('client');
    expect(screen.getByText('Client Dupont')).toBeTruthy();
    expect(document.querySelector('.sm-note').textContent.trim()).not.toBe('');
  });
});

describe('Mes réunions — repliée pendant l’enregistrement', () => {
  it('une entrée à la place de la liste ; la déplier la montre', async () => {
    setup({ folded: true });
    expect(screen.queryByText('Point produit')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    const entry = screen.getByRole('button', { name: /Mes réunions/ });
    expect(entry.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(entry);
    expect(screen.getByText('Point produit')).toBeTruthy();
    expect(searchBox()).toBeTruthy();
    await userEvent.click(entry);
    expect(screen.queryByText('Point produit')).toBeNull();
  });
});
