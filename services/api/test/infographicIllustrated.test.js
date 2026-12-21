/**
 * Infographie ILLUSTRÉE — la seconde infographie d'une réunion, dessinée par le
 * modèle d'image (lib/infographicIllustrated.js).
 *
 * Ce que ces tests tiennent :
 *   - elle n'existe que si l'administrateur l'a allumée (éteinte par défaut :
 *     chaque image est facturée) ;
 *   - sa consigne reste courte, part du COMPTE RENDU, et joint les notes et les
 *     trois contextes — relus en base, jamais pris dans le corps ;
 *   - elle vit À CÔTÉ de celle en gabarit : créer, lire ou supprimer l'une ne
 *     touche pas l'autre ;
 *   - le drapeau finit toujours en `ready` ou `error`.
 *
 * Aucun appel réel : le client OpenAI est factice (helpers.js). La durée et la
 * qualité d'une vraie image ne se jugent qu'en recette.
 */
import { describe, it, expect } from 'vitest';
import { buildTestApp, identityHeaders, userDoc } from './helpers.js';
import { ownerFilter } from '../lib/ownerScope.js';
import { INFOGRAPHIC_LAYOUT_RULES } from '../lib/prompts.js';
import { INFOGRAPHICS_COLLECTION } from '../lib/infographic.js';
import {
  ILLUSTRATED_PROMPT_MAX,
  INFOGRAPHIC_IMAGES_COLLECTION,
  illustratedInfographicPrompt,
  reportTextOf,
} from '../lib/infographicIllustrated.js';
import {
  DEFAULT_INFOGRAPHIC_IMAGE_MODEL,
  INFOGRAPHIC_IMAGE_MODELS,
} from '../lib/infographicModels.js';
import { measureUsage } from '../lib/costs/usage.js';
import { ASSUMPTIONS } from '../lib/costs/assumptions.js';
import { activeModels, estimateCosts } from '../lib/costs/estimate.js';
import { effectivePricing } from '../lib/costs/pricing.js';

const EMAIL = 'alex@myalfred.ai';
const OTHER = 'intrus@client.fr';
const ADMIN = 'patron@client.fr';

const REPORT = '<h2>Décisions</h2><ul><li>Budget INITECH de 12 000 € validé</li></ul>';
const LAYOUT = JSON.stringify({ gabarit: 'synthese', titre: 'INITECH', sujets: [] });

function resumePayload(overrides = {}) {
  return {
    transcription: 'On a parlé du projet INITECH. Budget : 12 000 €.',
    systemPrompt: 'Tu es un rédacteur de comptes-rendus.',
    template: 'standard',
    language: 'fr',
    actions: [],
    versionId: 'v1-uuid',
    meetingId: null,
    isEdit: false,
    notes: 'INITECH s’écrit en capitales.',
    ...overrides,
  };
}

/** Le modèle de rédaction rend REPORT ; celui du gabarit, un contenu minimal. */
function testApp({ seed = {}, ...options } = {}) {
  return buildTestApp({
    ...options,
    seed: { user: [userDoc(ADMIN, { role: 'admin' })], ...seed },
    openai: {
      chat: (params) =>
        params?.messages?.[0]?.content === INFOGRAPHIC_LAYOUT_RULES ? LAYOUT : REPORT,
      ...(options.openai || {}),
    },
  });
}

function postJson(app, url, body, email = EMAIL) {
  return app.inject({
    method: 'POST',
    url,
    headers: { ...identityHeaders(email, 'Alex Dupont'), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
const getJson = (app, url, email = EMAIL) =>
  app.inject({ method: 'GET', url, headers: identityHeaders(email) });

const allow = (app) =>
  postJson(app, '/api/admin/settings/ai', { infographicIllustratedEnabled: true }, ADMIN);
const imageCalls = (ai) => ai.calls.filter((c) => c.method === 'generateImage');
const meetingOf = (db, meetingId, email = EMAIL) =>
  db.collection('resume').findOne(ownerFilter(email, { meetingId }));

describe('consigne de l’infographie illustrée', () => {
  it('une phrase, la langue, puis le compte rendu et les notes', () => {
    const prompt = illustratedInfographicPrompt({
      report: 'Budget validé.',
      notes: 'INITECH en capitales.',
      language: 'fr',
    });
    expect(prompt.split('\n')[0]).toBe(
      'Crée une infographie au format portrait à partir du compte rendu de réunion ci-dessous.',
    );
    expect(prompt).toContain('rédigés en français');
    expect(prompt).toContain('#COMPTE RENDU\nBudget validé.');
    expect(prompt).toContain('#NOTES\nINITECH en capitales.');
    // Sans contexte, pas de rubrique vide.
    expect(prompt).not.toContain('#CONTEXTE');
  });

  it('joint les trois contextes, déclarés éclairage et non source', () => {
    const prompt = illustratedInfographicPrompt({
      report: 'Budget validé.',
      language: 'en',
      orgContext: 'Acme conçoit des pompes à chaleur.',
      userContext: 'Je suis responsable commercial.',
      tag: { label: 'Atlas', context: 'Rénovation du siège.' },
    });
    expect(prompt).toContain('in English');
    expect(prompt).toContain('Organisation : Acme conçoit des pompes à chaleur.');
    expect(prompt).toContain('Utilisateur : Je suis responsable commercial.');
    expect(prompt).toContain('Dossier « Atlas » : Rénovation du siège.');
    expect(prompt).toContain('Ce ne sont PAS des sources');
    expect(prompt).toContain('#NOTES\n(aucune)');
  });

  it('logos à ajouter : le modèle le sait, et n’en dessine ni n’en invente aucun', () => {
    const lines = (logos) =>
      illustratedInfographicPrompt({ report: 'Budget validé.', language: 'fr', logos }).split('\n');
    // La phrase suit celle de la langue, avant les matériaux.
    expect(lines({ company: true, tag: true })[2]).toBe(
      "Le logo de l'entreprise et celui du client ou du projet seront ajoutés tels quels dans un bandeau sous l'image : n'en dessine aucun, et n'invente aucun logo.",
    );
    expect(lines({ company: true, tag: false })[2]).toBe(
      "Le logo de l'entreprise sera ajouté tel quel dans un bandeau sous l'image : ne le dessine pas, et n'invente aucun logo.",
    );
    expect(lines({ company: false, tag: true })[2]).toBe(
      "Le logo du client ou du projet sera ajouté tel quel dans un bandeau sous l'image : ne le dessine pas, et n'invente aucun logo.",
    );
    // Logo d'entreprise : son nom et son slogan ne s'écrivent pas non plus en
    // en-tête ni en pied — le modèle les tirait du contexte « Organisation »
    // et dessinait une marque à côté de la vraie (recette du 2026-12-16).
    const companyName =
      "N'écris pas non plus le nom, le slogan ou la signature de l'entreprise qui organise la réunion en en-tête ni en pied de page : le bandeau en tient lieu.";
    expect(lines({ company: true, tag: true })[3]).toBe(companyName);
    expect(lines({ company: true, tag: false })[3]).toBe(companyName);
    // Logo du tag seul : le client reste le sujet, son nom peut s'écrire.
    expect(lines({ company: false, tag: true })[3]).toBe('');
    // Aucun logo : la consigne d'avant, mot pour mot.
    const without = illustratedInfographicPrompt({ report: 'Budget validé.', language: 'fr' });
    expect(lines({ company: false, tag: false }).join('\n')).toBe(without);
    expect(without).not.toContain('logo');
  });

  it('un compte rendu trop long cède la place : la consigne reste sous la borne', () => {
    const prompt = illustratedInfographicPrompt({
      report: 'mot '.repeat(20000),
      notes: 'Note à garder.',
      tag: { label: 'Atlas', context: 'Contexte à garder.' },
    });
    expect(prompt.length).toBeLessThanOrEqual(ILLUSTRATED_PROMPT_MAX);
    expect(prompt).toContain('[…]');
    expect(prompt).toContain('Note à garder.');
    expect(prompt).toContain('Contexte à garder.');
  });

  it('le compte rendu courant, en texte ; rien sans compte rendu', () => {
    expect(reportTextOf({ resume: REPORT })).toContain('Budget INITECH de 12 000 € validé');
    expect(reportTextOf({ resume: REPORT })).not.toContain('<li>');
    // Réunion d'avant le champ `resume` à jour : sa dernière version.
    expect(reportTextOf({ versions: [{ html: '<p>Un</p>' }, { html: '<p>Deux</p>' }] })).toBe(
      'Deux',
    );
    expect(reportTextOf({})).toBe('');
    expect(reportTextOf(null)).toBe('');
  });
});

describe('réglage Administration → Modèles IA', () => {
  it('éteinte par défaut ; allumée, la sonde publique le dit', async () => {
    const { app } = testApp();
    const initial = await getJson(app, '/api/admin/settings/ai', ADMIN);
    expect(JSON.parse(initial.body).settings.infographicIllustratedEnabled).toBe(false);
    const probe = () => app.inject({ method: 'GET', url: '/api/auth/config' });
    expect(JSON.parse((await probe()).body).infographic).toEqual({
      enabled: true,
      illustrated: false,
    });

    expect((await allow(app)).statusCode).toBe(200);
    expect(JSON.parse((await probe()).body).infographic.illustrated).toBe(true);
    const after = await getJson(app, '/api/admin/settings/ai', ADMIN);
    expect(JSON.parse(after.body).settings.infographicIllustratedEnabled).toBe(true);
    // L'autre interrupteur n'a pas bougé : champ absent = inchangé.
    expect(JSON.parse(after.body).settings.infographicEnabled).toBe(true);
  });

  it('couper l’infographie ferme aussi l’illustrée', async () => {
    const { app } = testApp();
    await allow(app);
    await postJson(app, '/api/admin/settings/ai', { infographicEnabled: false }, ADMIN);
    const probe = await app.inject({ method: 'GET', url: '/api/auth/config' });
    expect(JSON.parse(probe.body).infographic).toEqual({ enabled: false, illustrated: false });
  });

  it('un booléen strict, comme les autres réglages', async () => {
    const { app } = testApp();
    const res = await postJson(
      app,
      '/api/admin/settings/ai',
      { infographicIllustratedEnabled: 'oui' },
      ADMIN,
    );
    expect(res.statusCode).toBe(400);
  });
});

describe('moteur de rendu choisi par l’administrateur', () => {
  it('Flare 2.6 enregistré : c’est lui qui dessine l’image suivante', async () => {
    const { app, ai } = testApp();
    await allow(app);
    const saved = await postJson(
      app,
      '/api/admin/settings/ai',
      { infographicImageModel: 'gpt-image-2.6-flare' },
      ADMIN,
    );
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body).settings.infographicImageModel).toBe('gpt-image-2.6-flare');

    await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated' }),
    );
    await app.background.drain();
    expect(imageCalls(ai)[0].params.model).toBe('gpt-image-2.6-flare');
  });

  it('chaque moteur proposé arrive avec le prix d’une image, et son fournisseur', async () => {
    const { app } = testApp();
    const body = JSON.parse((await getJson(app, '/api/admin/settings/ai', ADMIN)).body);
    expect(body.settings.infographicImageModels).toEqual(INFOGRAPHIC_IMAGE_MODELS);
    expect(body.settings.infographicImageProviders['gpt-image-2.6-flare']).toBe('openai');
    expect(body.prices.infographicImage.map((entry) => entry.model)).toEqual(
      INFOGRAPHIC_IMAGE_MODELS,
    );
    for (const entry of body.prices.infographicImage) {
      expect(entry.unitEur, entry.model).toBeGreaterThan(0);
    }
    expect(body.prices.infographicImage.find((entry) => entry.current).model).toBe(
      DEFAULT_INFOGRAPHIC_IMAGE_MODEL,
    );
  });

  it('un moteur hors liste est refusé à l’enregistrement', async () => {
    const { app } = testApp();
    const res = await postJson(
      app,
      '/api/admin/settings/ai',
      { infographicImageModel: 'gpt-image-2.6' },
      ADMIN,
    );
    expect(res.statusCode).toBe(400);
  });
});

describe('/api/resume — infographie illustrée demandée', () => {
  it('interrupteur éteint : le compte rendu part sans elle, sans dessin ni erreur', async () => {
    const { app, db, ai } = testApp();
    const res = await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated' }),
    );
    expect(res.statusCode).toBe(200);
    const parsed = JSON.parse(res.body);
    expect(parsed.infographicIllustrated).toBeUndefined();
    // …et celle en gabarit n'est pas générée à sa place.
    expect(parsed.infographic).toBeUndefined();
    await app.background.drain();
    expect(imageCalls(ai)).toHaveLength(0);
    expect((await meetingOf(db, parsed.meetingId)).infographicIllustrated).toBeUndefined();
  });

  it('allumée : `pending` avant la réponse, puis l’image + `ready` en tâche de fond', async () => {
    const { app, db, ai } = testApp({
      seed: {
        userConfig: [{ email: EMAIL, emailLower: EMAIL, context: 'Je suis chef de projet.' }],
        userTags: [
          {
            email: EMAIL,
            emailLower: EMAIL,
            id: 'tag-atlas',
            label: 'Atlas',
            context: 'Rénovation du siège.',
          },
        ],
      },
    });
    await allow(app);
    const res = await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated', tagId: 'tag-atlas' }),
    );
    const parsed = JSON.parse(res.body);
    expect(parsed.infographicIllustrated).toBe('pending');
    expect(parsed.infographic).toBeUndefined();
    const { meetingId } = parsed;
    expect(['pending', 'ready']).toContain(
      (await meetingOf(db, meetingId)).infographicIllustrated.status,
    );

    await app.background.drain();

    const doc = await meetingOf(db, meetingId);
    expect(doc.infographicIllustrated.status).toBe('ready');
    // L'infographie en gabarit n'a pas été demandée : elle n'existe pas.
    expect(doc.infographic).toBeUndefined();
    const stored = await db
      .collection(INFOGRAPHIC_IMAGES_COLLECTION)
      .findOne(ownerFilter(EMAIL, { meetingId }));
    expect(stored.image).toBe('aW1hZ2UtZmFjdGljZQ==');
    expect(stored.emailLower).toBe(EMAIL);

    // UN dessin, sur le modèle d'image, à partir du compte rendu ÉCRIT.
    const [draw] = imageCalls(ai);
    expect(imageCalls(ai)).toHaveLength(1);
    expect(draw.params.model).toBe(DEFAULT_INFOGRAPHIC_IMAGE_MODEL);
    expect(draw.params.prompt).toContain('Budget INITECH de 12 000 € validé');
    expect(draw.params.prompt).not.toContain('On a parlé du projet INITECH');
    expect(draw.params.prompt).toContain('INITECH s’écrit en capitales.');
    // Les contextes du compte et du tag, relus en base.
    expect(draw.params.prompt).toContain('Utilisateur : Je suis chef de projet.');
    expect(draw.params.prompt).toContain('Dossier « Atlas » : Rénovation du siège.');
  });

  it('logo d’entreprise et logo du tag renseignés : la consigne annonce le bandeau', async () => {
    const { app, ai } = testApp({
      seed: {
        appSettings: [{ key: 'branding', companyLogo: 'data:image/png;base64,iVBORw0KGgoAAAA' }],
        // Un tag SANS contexte : son logo compte quand même.
        userTags: [
          {
            email: EMAIL,
            emailLower: EMAIL,
            id: 'tag-atlas',
            label: 'Atlas',
            logoAt: '2026-12-01',
          },
        ],
      },
    });
    await allow(app);
    await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated', tagId: 'tag-atlas' }),
    );
    await app.background.drain();
    expect(imageCalls(ai)[0].params.prompt).toContain(
      "Le logo de l'entreprise et celui du client ou du projet seront ajoutés tels quels",
    );
    expect(imageCalls(ai)[0].params.prompt).toContain(
      "N'écris pas non plus le nom, le slogan ou la signature de l'entreprise",
    );
  });

  it('le logo d’un tag d’un AUTRE compte ne compte pas ; sans logo, rien n’est annoncé', async () => {
    const { app, ai } = testApp({
      seed: {
        userTags: [
          {
            email: OTHER,
            emailLower: OTHER,
            id: 'tag-secret',
            label: 'Secret',
            logoAt: '2026-12-01',
          },
        ],
      },
    });
    await allow(app);
    await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated', tagId: 'tag-secret' }),
    );
    await app.background.drain();
    expect(imageCalls(ai)[0].params.prompt).not.toContain('logo');
  });

  it('le contexte d’un tag d’un AUTRE compte ne part pas', async () => {
    const { app, ai } = testApp({
      seed: {
        userTags: [
          {
            email: OTHER,
            emailLower: OTHER,
            id: 'tag-secret',
            label: 'Secret',
            context: 'Fusion confidentielle.',
          },
        ],
      },
    });
    await allow(app);
    await postJson(
      app,
      '/api/resume',
      resumePayload({ infographic: true, infographicKind: 'illustrated', tagId: 'tag-secret' }),
    );
    await app.background.drain();
    expect(imageCalls(ai)[0].params.prompt).not.toContain('Fusion confidentielle');
  });

  it('modèle d’image en panne, ou image absente → `error`, jamais `pending` à demeure', async () => {
    for (const generateImage of [
      () => {
        throw new Error('quota dépassé');
      },
      () => ({ b64: '' }),
    ]) {
      const { app, db } = testApp({ openai: { generateImage } });
      await allow(app);
      const res = await postJson(
        app,
        '/api/resume',
        resumePayload({ infographic: true, infographicKind: 'illustrated' }),
      );
      const { meetingId } = JSON.parse(res.body);
      await app.background.drain();
      expect((await meetingOf(db, meetingId)).infographicIllustrated.status).toBe('error');
    }
  });
});

describe('les deux infographies d’une réunion', () => {
  /** Une réunion portant l'infographie en gabarit, illustrée permise. */
  async function meetingWithLayout() {
    const built = testApp();
    await allow(built.app);
    const res = await postJson(built.app, '/api/resume', resumePayload({ infographic: true }));
    const { meetingId } = JSON.parse(res.body);
    await built.app.background.drain();
    return { ...built, meetingId };
  }

  it('créer l’illustrée depuis l’onglet Résumé garde celle en gabarit', async () => {
    const { app, db, ai, meetingId } = await meetingWithLayout();
    const regen = await postJson(app, '/api/infographic/regenerate', {
      meetingId,
      kind: 'illustrated',
      language: 'en',
    });
    expect(regen.statusCode).toBe(200);
    expect(JSON.parse(regen.body).status).toBe('pending');
    await app.background.drain();

    const doc = await meetingOf(db, meetingId);
    expect(doc.infographic.status).toBe('ready');
    expect(doc.infographicIllustrated.status).toBe('ready');
    // La langue du clic, pas celle de la réunion.
    expect(imageCalls(ai)[0].params.prompt).toContain('in English');

    const layout = JSON.parse((await getJson(app, `/api/infographic?meetingId=${meetingId}`)).body);
    expect(layout.layout).toBeTruthy();
    expect(layout.dataUrl).toBeUndefined();
    const drawn = JSON.parse(
      (await getJson(app, `/api/infographic?meetingId=${meetingId}&kind=illustrated`)).body,
    );
    expect(drawn).toMatchObject({
      status: 'ready',
      dataUrl: 'data:image/png;base64,aW1hZ2UtZmFjdGljZQ==',
    });
    expect(drawn.layout).toBeUndefined();
  });

  it('supprimer l’une laisse l’autre', async () => {
    const { app, db, meetingId } = await meetingWithLayout();
    await postJson(app, '/api/infographic/regenerate', { meetingId, kind: 'illustrated' });
    await app.background.drain();

    await postJson(app, '/api/infographic/delete', { meetingId, kind: 'illustrated' });
    let doc = await meetingOf(db, meetingId);
    expect(doc.infographicIllustrated).toBeUndefined();
    expect(doc.infographic.status).toBe('ready');
    const filter = ownerFilter(EMAIL, { meetingId });
    expect(await db.collection(INFOGRAPHIC_IMAGES_COLLECTION).findOne(filter)).toBeNull();
    expect(await db.collection(INFOGRAPHICS_COLLECTION).findOne(filter)).not.toBeNull();

    // Dans l'autre sens : celle en gabarit part, l'illustrée (redessinée) reste.
    await postJson(app, '/api/infographic/regenerate', { meetingId, kind: 'illustrated' });
    await app.background.drain();
    await postJson(app, '/api/infographic/delete', { meetingId });
    doc = await meetingOf(db, meetingId);
    expect(doc.infographic).toBeUndefined();
    expect(doc.infographicIllustrated.status).toBe('ready');
    expect(await db.collection(INFOGRAPHIC_IMAGES_COLLECTION).findOne(filter)).not.toBeNull();
  });

  it('la réunion supprimée emporte les deux images', async () => {
    const { app, db, meetingId } = await meetingWithLayout();
    await postJson(app, '/api/infographic/regenerate', { meetingId, kind: 'illustrated' });
    await app.background.drain();
    await postJson(app, '/api/history/delete', { meetingId });
    const filter = ownerFilter(EMAIL, { meetingId });
    expect(await db.collection(INFOGRAPHIC_IMAGES_COLLECTION).findOne(filter)).toBeNull();
    expect(await db.collection(INFOGRAPHICS_COLLECTION).findOne(filter)).toBeNull();
  });
});

describe('POST /api/infographic/regenerate — illustrée', () => {
  it('interrupteur éteint → 409 `infographic_illustrated_disabled`, jamais 403', async () => {
    const { app, ai } = testApp();
    const res = await postJson(app, '/api/resume', resumePayload());
    const { meetingId } = JSON.parse(res.body);
    const regen = await postJson(app, '/api/infographic/regenerate', {
      meetingId,
      kind: 'illustrated',
    });
    expect(regen.statusCode).toBe(409);
    expect(JSON.parse(regen.body)).toEqual({ error: 'infographic_illustrated_disabled' });
    await app.background.drain();
    expect(imageCalls(ai)).toHaveLength(0);
  });

  it('réunion sans compte rendu → 400 `no_summary` ; réunion d’autrui → 404', async () => {
    const { app } = testApp({
      seed: {
        resume: [
          { email: EMAIL, emailLower: EMAIL, meetingId: 'sans-cr', transcription: 'Bonjour.' },
          { email: OTHER, emailLower: OTHER, meetingId: 'a-autrui', resume: REPORT },
        ],
      },
    });
    await allow(app);
    const empty = await postJson(app, '/api/infographic/regenerate', {
      meetingId: 'sans-cr',
      kind: 'illustrated',
    });
    expect(empty.statusCode).toBe(400);
    expect(JSON.parse(empty.body)).toEqual({ error: 'no_summary' });
    const foreign = await postJson(app, '/api/infographic/regenerate', {
      meetingId: 'a-autrui',
      kind: 'illustrated',
    });
    expect(foreign.statusCode).toBe(404);
  });

  it('déjà en cours → pas de second dessin (double facturation)', async () => {
    const { app, ai } = testApp({
      seed: {
        resume: [
          {
            email: EMAIL,
            emailLower: EMAIL,
            meetingId: 'en-cours',
            resume: REPORT,
            infographicIllustrated: { status: 'pending', updatedAt: '2026-12-15T10:00:00.000Z' },
          },
        ],
      },
    });
    await allow(app);
    const regen = await postJson(app, '/api/infographic/regenerate', {
      meetingId: 'en-cours',
      kind: 'illustrated',
    });
    expect(JSON.parse(regen.body)).toEqual({
      status: 'pending',
      updatedAt: '2026-12-15T10:00:00.000Z',
    });
    await app.background.drain();
    expect(imageCalls(ai)).toHaveLength(0);
  });

  it('GET : l’image d’autrui reste introuvable', async () => {
    const { app } = testApp({
      seed: {
        resume: [
          {
            email: OTHER,
            emailLower: OTHER,
            meetingId: 'a-autrui',
            resume: REPORT,
            infographicIllustrated: { status: 'ready', updatedAt: '2026-12-15T10:00:00.000Z' },
          },
        ],
        infographicImages: [
          { email: OTHER, emailLower: OTHER, meetingId: 'a-autrui', image: 'c2VjcmV0' },
        ],
      },
    });
    const res = await getJson(app, '/api/infographic?meetingId=a-autrui&kind=illustrated');
    expect(res.statusCode).toBe(404);
  });
});

describe('dépenses — une image dessinée se compte à part', () => {
  const RANGE = { from: new Date('2026-12-01'), to: new Date('2026-12-31') };
  const meeting = (extra) => ({
    emailLower: EMAIL,
    now: '2026-12-10T10:00:00.000Z',
    meetingDuration: 3600,
    transcriptionChars: 50000,
    ...extra,
  });

  it('compte l’illustrée dessinée ou en cours, pas celle en échec', () => {
    const usage = measureUsage({
      ...RANGE,
      meetings: [
        meeting({ infographicIllustrated: { status: 'ready', updatedAt: '2026-12-10T10:05:00Z' } }),
        meeting({ infographicIllustrated: { status: 'error', updatedAt: '2026-12-10T10:05:00Z' } }),
        meeting({ infographic: { status: 'ready', updatedAt: '2026-12-10T10:05:00Z' } }),
      ],
    });
    expect(usage.illustratedInfographics).toBe(1);
    expect(usage.infographics).toBe(1);
  });

  it('son poste n’apparaît que si la période en compte, au prix des jetons d’image', () => {
    const models = activeModels({}, {});
    const pricing = effectivePricing(null);
    const price = pricing.models[DEFAULT_INFOGRAPHIC_IMAGE_MODEL];
    const estimate = (meetings) =>
      estimateCosts({
        usage: measureUsage({ ...RANGE, meetings }),
        models,
        pricing,
        spanDays: 30,
      });

    const without = estimate([meeting({})]);
    expect(without.lines.map((line) => line.id)).not.toContain('infographicIllustrated');

    const withOne = estimate([
      meeting({ infographicIllustrated: { status: 'ready', updatedAt: '2026-12-10T10:05:00Z' } }),
    ]);
    const line = withOne.lines.find((l) => l.id === 'infographicIllustrated');
    expect(line).toMatchObject({ count: 1, models: [DEFAULT_INFOGRAPHIC_IMAGE_MODEL] });
    const expectedUsd =
      (price.imageTokens * price.imageOutputMTok) / 1e6 +
      ((ASSUMPTIONS.illustratedPromptChars / ASSUMPTIONS.charsPerToken) * price.inputMTok) / 1e6;
    expect(line.periodEur).toBeCloseTo(expectedUsd * pricing.fx.usdToEur, 3);
    expect(withOne.usage.illustratedInfographics).toBe(1);
    // Facultative : elle ne gonfle pas « une heure de myBrief ».
    expect(withOne.perHourEur).toBeCloseTo(withOne.periodEur, 6);
    expect(without.perHourEur).toBeLessThan(withOne.perHourEur);
  });
});
