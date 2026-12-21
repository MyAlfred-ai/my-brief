/**
 * Invite « Créer une infographie » — l'emplacement de la miniature propose la
 * création quand un compte rendu existe sans image.
 *
 * Ce qui se vérifie ici et nulle part ailleurs :
 *   - l'invite n'apparaît QUE lorsque la réunion affichée a un compte rendu,
 *     que l'administration propose l'infographie, qu'un groupe du compte en
 *     donne le droit, et qu'aucune image (ni génération) n'existe — un bouton
 *     qui échouerait au clic est pire qu'absent ;
 *   - sans le droit, une image existante se regarde, se télécharge et se
 *     supprime, mais ne se régénère pas ;
 *   - le clic lance la génération et l'invite cède la place à l'animation,
 *     sans rechargement.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { uiTextData } from '../config/uiText.js';

const apiGet = vi.fn(async () => ({ ok: true, status: 200, data: { status: 'none' } }));
const apiPost = vi.fn(async () => ({
  ok: true,
  status: 200,
  data: { status: 'pending', updatedAt: 't1' },
}));
vi.mock('../services/apiClient.js', () => ({
  get: (...args) => apiGet(...args),
  post: (...args) => apiPost(...args),
}));
// Le rendu PNG (html2canvas) n'a pas de sens sous jsdom : on vérifie qu'il est
// DEMANDÉ avec le contenu affiché, et que le fichier part.
const renderPng = vi.fn(async () => new Blob(['png'], { type: 'image/png' }));
const saveFile = vi.fn(async () => {});
vi.mock('../lib/infographic/exportPng.js', () => ({
  renderInfographicPng: (...args) => renderPng(...args),
}));
// Pas de canvas sous jsdom : la composition du bandeau de logos de
// l'illustrée est remplacée par une fausse, qui note ce qu'on lui demande de
// coller (le rendu réel se vérifie dans Chromium, cf. lib/infographic/logoBand.js).
const COMPOSED = 'data:image/png;base64,COMPOSED';
const composeBand = vi.fn(async () => COMPOSED);
vi.mock('../lib/infographic/logoBand.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    createLogoBandComposer: () => real.createLogoBandComposer((...args) => composeBand(...args)),
  };
});
vi.mock('../platform/download.js', () => ({
  saveFile: (...args) => saveFile(...args),
  interceptAnchorDownload: () => {},
}));

const { default: ResumeOverlays } = await import('./ResumeOverlays.svelte');
const { auth } = await import('../stores/auth.js');
const { historyItems } = await import('../stores/history.js');
const { resetInfographic } = await import('../stores/infographic.js');
const { resetCompanyLogo } = await import('../stores/companyLogo.js');
const { tags } = await import('../stores/tags.js');

const T = uiTextData.fr.infographic;

/** Réunion AVEC compte rendu (une version) et sans infographie. */
const meetingWithSummary = (over = {}) => ({
  meetingId: 'm-1',
  resume: '<h1>CR</h1>',
  versions: [{ id: 'v1', html: '<h1>CR</h1>' }],
  ...over,
});

/**
 * L'interrupteur de l'onglet IA (capacité) et le droit tenu des groupes
 * (identité) : les deux doivent être là pour créer une image.
 */
function setAccess({ enabled = true, right = true } = {}) {
  auth.update((state) => ({
    ...state,
    user: { email: 'alex@myalfred.ai', rights: { infographic: right } },
    capabilities: { ...state.capabilities, infographic: { enabled } },
  }));
}
const setCapability = (enabled) => setAccess({ enabled });

const READY = {
  ok: true,
  status: 200,
  data: { status: 'ready', dataUrl: 'data:image/png;base64,AAA', updatedAt: 't1' },
};

beforeEach(() => {
  vi.clearAllMocks();
  resetInfographic();
  tags.set([]);
  setAccess();
  historyItems.set([meetingWithSummary()]);
});

/** Ouvre le menu « ⋯ » d'une infographie et rend ses actions, par nom. */
async function openMenu(label) {
  await userEvent.click(await screen.findByRole('button', { name: label }));
  return (name) => screen.queryByRole('menuitem', { name });
}

describe('ResumeOverlays — invite « Créer une infographie »', () => {
  it('visible quand un compte rendu existe sans image', () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.getByRole('button', { name: T.createInvite })).toBeTruthy();
  });

  it('absente sans compte rendu (réunion en cours jamais résumée)', () => {
    historyItems.set([meetingWithSummary({ resume: '', versions: [] })]);
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it("absente quand l'administration a coupé la fonctionnalité", () => {
    setCapability(false);
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it('absente quand aucun groupe du compte n en donne le droit', () => {
    setAccess({ right: false });
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it('absente pendant la génération du résumé et sans réunion affichée', () => {
    const { unmount } = render(ResumeOverlays, { meetingId: 'm-1', isGenerating: true });
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
    unmount();
    render(ResumeOverlays, { meetingId: null });
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it("le clic lance la génération : l'invite cède la place à l'animation", async () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(screen.getByRole('button', { name: T.createInvite }));

    expect(apiPost).toHaveBeenCalledWith('/infographic/regenerate', {
      meetingId: 'm-1',
      language: 'fr',
    });
    expect(await screen.findByRole('status', { name: T.pendingLabel })).toBeTruthy();
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it('sans le droit, une image existante se garde : téléchargée, supprimée, jamais régénérée', async () => {
    setAccess({ right: false });
    apiGet.mockResolvedValue(READY);
    historyItems.set([meetingWithSummary({ infographic: { status: 'ready', updatedAt: 't1' } })]);
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(await screen.findByRole('button', { name: T.openAria })).toBeTruthy();
    const action = await openMenu(T.menuLabel);
    expect(action(T.downloadShort).tagName).toBe('A');
    expect(action(T.removeShort)).toBeTruthy();
    expect(action(T.regenerateShort)).toBeNull();
  });

  it('une image déjà là : miniature, pas d’invite', async () => {
    apiGet.mockResolvedValue(READY);
    historyItems.set([meetingWithSummary({ infographic: { status: 'ready', updatedAt: 't1' } })]);
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(await screen.findByRole('button', { name: T.openAria })).toBeTruthy();
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it('sous la miniature : son nom, et UN bouton qui ouvre ses actions nommées — plus d’icônes muettes', async () => {
    apiGet.mockResolvedValue(READY);
    historyItems.set([meetingWithSummary({ infographic: { status: 'ready', updatedAt: 't1' } })]);
    const { container } = render(ResumeOverlays, { meetingId: 'm-1' });
    await screen.findByRole('button', { name: T.openAria });
    expect(container.querySelector('.igc-name').textContent.trim()).toBe(T.shortLabel);
    // Fermé : la miniature et le bouton du menu, rien d'autre à deviner.
    expect(container.querySelectorAll('.igc-card button, .igc-card a')).toHaveLength(2);
    const action = await openMenu(T.menuLabel);
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent.trim())).toEqual([
      T.view,
      T.downloadShort,
      T.regenerateShort,
      T.removeShort,
    ]);
    // « Voir en grand » ouvre la visionneuse, comme un clic sur la miniature.
    await userEvent.click(action(T.view));
    expect(await screen.findByRole('dialog', { name: T.title })).toBeTruthy();
  });
});

describe('ResumeOverlays — infographie en gabarit', () => {
  const LAYOUT = {
    version: 1,
    gabarit: 'bilan',
    langue: 'fr',
    titre: 'Sprint 14 : objectifs tenus',
    sousTitre: '',
    heros: { valeur: '8/10', libelle: 'objectifs atteints', icone: 'cible' },
    chiffres: [],
    repartition: null,
    sujets: [],
    decisions: [],
    vigilances: [],
    jalons: [],
    options: [],
    idees: [],
    bilan: { reussites: ['Démo réussie'], difficultes: ['Revues lentes'], essais: [] },
    participants: [],
    prochaineEtape: '',
    actions: [{ texte: 'Créer le créneau de revue', responsable: 'Ben Nguyen', echeance: '' }],
    actionsTotal: 1,
    date: null,
    dureeSec: null,
  };
  const READY_LAYOUT = {
    ok: true,
    status: 200,
    data: { status: 'ready', layout: LAYOUT, updatedAt: 't1' },
  };

  const COMPANY = 'data:image/png;base64,Q09NUEFOWQ==';
  /** GET /infographic → le contenu ; GET /branding/company-logo → `company`. */
  const serve = (company = '') =>
    apiGet.mockImplementation(async (path) =>
      path.startsWith('/branding/company-logo')
        ? { ok: true, status: 200, data: { companyLogo: company } }
        : READY_LAYOUT,
    );

  beforeEach(() => {
    resetCompanyLogo();
    serve();
    historyItems.set([meetingWithSummary({ infographic: { status: 'ready', updatedAt: 't1' } })]);
  });

  it("deux logos : celui de l'entreprise en tête, celui de l'application en pied avec « myBrief »", async () => {
    serve(COMPANY);
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(await screen.findByRole('button', { name: T.openAria }));
    const dialog = screen.getByRole('dialog', { name: T.title });
    await waitFor(() =>
      expect(dialog.querySelector('.ig-logo-badge img')?.getAttribute('src')).toBe(COMPANY),
    );
    const made = dialog.querySelector('.ig-made');
    expect(made.textContent).toContain(T.sheet.madeWith);
    expect(made.querySelector('img').getAttribute('src')).not.toBe(COMPANY);
  });

  it("sans logo d'entreprise, celui de l'application prend sa place en tête", async () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(await screen.findByRole('button', { name: T.openAria }));
    const dialog = screen.getByRole('dialog', { name: T.title });
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith('/branding/company-logo'));
    const head = dialog.querySelector('.ig-logo-badge img').getAttribute('src');
    expect(head).toBeTruthy();
    expect(head).toBe(dialog.querySelector('.ig-made img').getAttribute('src'));
  });

  it('la miniature est la feuille elle-même — muette pour les lecteurs d’écran', async () => {
    const { container } = render(ResumeOverlays, { meetingId: 'm-1' });
    expect(await screen.findByRole('button', { name: T.openAria })).toBeTruthy();
    const mini = container.querySelector('.igc-mini .igx');
    expect(mini).toBeTruthy();
    expect(mini.getAttribute('aria-hidden')).toBe('true');
    expect(mini.textContent).toContain('Sprint 14 : objectifs tenus');
    // Pas d'image d'avant les gabarits.
    expect(container.querySelector('.igc-thumb img[alt="' + T.thumbAlt + '"]')).toBeNull();
  });

  it('en grand : du vrai texte, avec les libellés du gabarit', async () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(await screen.findByRole('button', { name: T.openAria }));
    const dialog = screen.getByRole('dialog', { name: T.title });
    expect(dialog.textContent).toContain('Sprint 14 : objectifs tenus');
    expect(dialog.textContent).toContain(T.sheet.worked);
    expect(dialog.textContent).toContain('Créer le créneau de revue');
  });

  it('télécharger rend l’image au clic, avec le contenu affiché, puis l’enregistre', async () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    await screen.findByRole('button', { name: T.openAria });
    // Un bouton, pas un lien : l'image n'existe qu'au moment du clic.
    const action = await openMenu(T.menuLabel);
    expect(action(T.downloadShort).tagName).toBe('BUTTON');
    await userEvent.click(action(T.downloadShort));
    expect(renderPng).toHaveBeenCalledTimes(1);
    expect(renderPng.mock.calls[0][0].layout).toEqual(LAYOUT);
    expect(saveFile).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'mybrief-infographie.png', mimeType: 'image/png' }),
    );
  });

  it('image impossible à préparer : un message, pas de fichier', async () => {
    renderPng.mockRejectedValueOnce(new Error('canvas'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(ResumeOverlays, { meetingId: 'm-1' });
    await screen.findByRole('button', { name: T.openAria });
    const action = await openMenu(T.menuLabel);
    await userEvent.click(action(T.downloadShort));
    expect(saveFile).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('ResumeOverlays — longueur du résumé (Pagimètre) dans le badge du template', () => {
  const PM = uiTextData.fr.pageMeter;

  it('rappelle la longueur MESURÉE, ramenée au pas du curseur, avec la demande en infobulle', () => {
    const { container } = render(ResumeOverlays, {
      showTag: true,
      tagIcon: '📝',
      tagLabel: 'Standard',
      tagLength: { pages: 1, measuredPages: 1.08 },
    });
    const length = container.querySelector('.resume-template-tag-length');
    expect(length.textContent).toBe('· ≈ 1 page');
    expect(length.getAttribute('title')).toBe(
      PM.tagTitle.replace('{requested}', '1 page').replace('{measured}', '1 page'),
    );
  });

  it('mesure absente (mise en forme retouchée par le modèle) : la longueur demandée', () => {
    const { container } = render(ResumeOverlays, {
      showTag: true,
      tagLabel: 'Standard',
      tagLength: { pages: 3, measuredPages: null },
    });
    expect(container.querySelector('.resume-template-tag-length').textContent).toBe('· ≈ 3 pages');
  });

  it('sans Pagimètre : le badge d’avant, sans longueur', () => {
    const { container } = render(ResumeOverlays, { showTag: true, tagLabel: 'Décision' });
    expect(container.querySelector('.resume-template-tag-length')).toBeNull();
  });
});

describe('ResumeOverlays — infographie illustrée (second bouton)', () => {
  const TI = T.illustrated;
  const DRAWN = {
    ok: true,
    status: 200,
    data: { status: 'ready', dataUrl: 'data:image/png;base64,BBB', updatedAt: 't1' },
  };
  /** L'administration propose aussi l'illustrée. */
  const allowIllustrated = (illustrated = true) =>
    auth.update((state) => ({
      ...state,
      capabilities: { ...state.capabilities, infographic: { enabled: true, illustrated } },
    }));

  it('non proposée : un seul bouton, sous son nom d’avant', () => {
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.getByRole('button', { name: T.createInvite })).toBeTruthy();
    expect(screen.queryByRole('button', { name: TI.createInvite })).toBeNull();
  });

  it('proposée : deux boutons, chacun dit son type', () => {
    allowIllustrated();
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.getByRole('button', { name: T.createInviteLayout })).toBeTruthy();
    expect(screen.getByRole('button', { name: TI.createInvite })).toBeTruthy();
    expect(screen.queryByRole('button', { name: T.createInvite })).toBeNull();
  });

  it('absent sans compte rendu, et sans le droit du groupe', () => {
    allowIllustrated();
    historyItems.set([meetingWithSummary({ resume: '', versions: [] })]);
    const { unmount } = render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.queryByRole('button', { name: TI.createInvite })).toBeNull();
    unmount();

    historyItems.set([meetingWithSummary()]);
    auth.update((state) => ({ ...state, user: { ...state.user, rights: { infographic: false } } }));
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(screen.queryByRole('button', { name: TI.createInvite })).toBeNull();
  });

  it('le clic demande le dessin : son bouton cède la place à l’animation, l’autre reste', async () => {
    allowIllustrated();
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(screen.getByRole('button', { name: TI.createInvite }));

    expect(apiPost).toHaveBeenCalledWith('/infographic/regenerate', {
      meetingId: 'm-1',
      language: 'fr',
      kind: 'illustrated',
    });
    expect(await screen.findByRole('status', { name: TI.pendingLabel })).toBeTruthy();
    expect(screen.queryByRole('button', { name: TI.createInvite })).toBeNull();
    expect(screen.getByRole('button', { name: T.createInviteLayout })).toBeTruthy();
  });

  it('refus du serveur : la phrase du refus, pas un échec générique', async () => {
    allowIllustrated();
    apiPost.mockResolvedValueOnce({ ok: false, status: 400, data: { error: 'no_summary' } });
    const { toasts } = await import('../stores/toasts.js');
    const { get } = await import('svelte/store');
    render(ResumeOverlays, { meetingId: 'm-1' });
    await userEvent.click(screen.getByRole('button', { name: TI.createInvite }));
    await waitFor(() =>
      expect(get(toasts).some((toast) => toast.message === T.noSummaryError)).toBe(true),
    );
  });

  it('dessinée : sa miniature, son nom et ses gestes nommés, à côté de l’invite de l’autre', async () => {
    allowIllustrated();
    apiGet.mockImplementation(async (url) =>
      url.includes('kind=illustrated')
        ? DRAWN
        : { ok: true, status: 200, data: { status: 'none' } },
    );
    historyItems.set([
      meetingWithSummary({ infographicIllustrated: { status: 'ready', updatedAt: 't1' } }),
    ]);
    render(ResumeOverlays, { meetingId: 'm-1' });

    const thumb = await screen.findByRole('button', { name: TI.openAria });
    expect(thumb.querySelector('img').getAttribute('src')).toBe('data:image/png;base64,BBB');
    expect(screen.getByText(TI.shortLabel, { selector: '.igc-name' })).toBeTruthy();
    const action = await openMenu(TI.menuLabel);
    expect(action(T.downloadShort).getAttribute('download')).toBe(
      'mybrief-infographie-illustree.png',
    );
    expect(action(TI.regenerateShort)).toBeTruthy();
    expect(action(T.removeShort)).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: T.createInviteLayout })).toBeTruthy();

    // En grand : la visionneuse porte le titre et l'image de CETTE infographie.
    await userEvent.click(thumb);
    const dialog = await screen.findByRole('dialog', { name: TI.title });
    expect(dialog.querySelector('img').getAttribute('src')).toBe('data:image/png;base64,BBB');
    // Ni logo d'entreprise ni tag : rien à coller, l'image du modèle telle quelle.
    expect(composeBand).not.toHaveBeenCalled();
  });

  it('logos de l’entreprise et du tag : vignette, visionneuse et téléchargement montrent la composée', async () => {
    const COMPANY = 'data:image/png;base64,Q09NUEFOWQ==';
    const TAG_LOGO = 'data:image/png;base64,VEFH';
    allowIllustrated();
    resetCompanyLogo();
    tags.set([{ id: 't-atlas', label: 'Atlas', color: 'blue', logoAt: 'l1' }]);
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/branding/company-logo'))
        return { ok: true, status: 200, data: { companyLogo: COMPANY } };
      if (url.startsWith('/tags/logo'))
        return { ok: true, status: 200, data: { dataUrl: TAG_LOGO } };
      return url.includes('kind=illustrated')
        ? DRAWN
        : { ok: true, status: 200, data: { status: 'none' } };
    });
    historyItems.set([
      meetingWithSummary({
        tagId: 't-atlas',
        infographicIllustrated: { status: 'ready', updatedAt: 't1' },
      }),
    ]);
    render(ResumeOverlays, { meetingId: 'm-1' });

    const thumb = await screen.findByRole('button', { name: TI.openAria });
    await waitFor(() => expect(thumb.querySelector('img').getAttribute('src')).toBe(COMPOSED));
    // Chaque logo part avec la légende qui dit ce qu'il est.
    expect(composeBand).toHaveBeenLastCalledWith('data:image/png;base64,BBB', [
      { src: COMPANY, label: TI.bandCompany, name: '' },
      { src: TAG_LOGO, label: TI.bandTag, name: 'Atlas' },
    ]);
    // Le menu télécharge la composée, pas l'image brute du modèle.
    const action = await openMenu(TI.menuLabel);
    expect(action(T.downloadShort).getAttribute('href')).toBe(COMPOSED);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(thumb);
    const dialog = await screen.findByRole('dialog', { name: TI.title });
    expect(dialog.querySelector('img').getAttribute('src')).toBe(COMPOSED);
  });

  it('composition en échec : l’image du modèle reste affichée', async () => {
    allowIllustrated();
    resetCompanyLogo();
    composeBand.mockRejectedValueOnce(new Error('canvas'));
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/branding/company-logo'))
        return { ok: true, status: 200, data: { companyLogo: 'data:image/png;base64,Q08=' } };
      return url.includes('kind=illustrated')
        ? DRAWN
        : { ok: true, status: 200, data: { status: 'none' } };
    });
    historyItems.set([
      meetingWithSummary({ infographicIllustrated: { status: 'ready', updatedAt: 't1' } }),
    ]);
    render(ResumeOverlays, { meetingId: 'm-1' });
    const thumb = await screen.findByRole('button', { name: TI.openAria });
    await waitFor(() => expect(composeBand).toHaveBeenCalled());
    await Promise.resolve();
    expect(thumb.querySelector('img').getAttribute('src')).toBe('data:image/png;base64,BBB');
  });

  it('éteinte par l’administration après coup : l’image reste, sans « Redessiner »', async () => {
    allowIllustrated(false);
    apiGet.mockImplementation(async (url) =>
      url.includes('kind=illustrated')
        ? DRAWN
        : { ok: true, status: 200, data: { status: 'none' } },
    );
    historyItems.set([
      meetingWithSummary({ infographicIllustrated: { status: 'ready', updatedAt: 't1' } }),
    ]);
    render(ResumeOverlays, { meetingId: 'm-1' });
    expect(await screen.findByRole('button', { name: TI.openAria })).toBeTruthy();
    const action = await openMenu(TI.menuLabel);
    expect(action(T.removeShort)).toBeTruthy();
    expect(action(TI.regenerateShort)).toBeNull();
  });

  it('supprimer l’illustrée ne supprime qu’elle', async () => {
    allowIllustrated();
    apiGet.mockImplementation(async (url) =>
      url.includes('kind=illustrated')
        ? DRAWN
        : { ok: true, status: 200, data: { status: 'none' } },
    );
    historyItems.set([
      meetingWithSummary({ infographicIllustrated: { status: 'ready', updatedAt: 't1' } }),
    ]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(ResumeOverlays, { meetingId: 'm-1' });
    const action = await openMenu(TI.menuLabel);
    await userEvent.click(action(T.removeShort));
    expect(confirmSpy).toHaveBeenCalledWith(TI.removeConfirm);
    expect(apiPost).toHaveBeenCalledWith('/infographic/delete', {
      meetingId: 'm-1',
      kind: 'illustrated',
    });
    confirmSpy.mockRestore();
  });
});
