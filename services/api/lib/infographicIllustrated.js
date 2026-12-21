/**
 * Infographie ILLUSTRÉE — l'image entière dessinée par le modèle d'image,
 * « comme dans ChatGPT ». La SECONDE infographie d'une réunion, à côté de
 * celle en gabarit (lib/infographic.js), jamais à sa place.
 *
 * ── Pourquoi elle revient ───────────────────────────────────────────────────
 * Jusqu'au 2026-11-17, toute infographie était dessinée par un modèle d'image.
 * Les gabarits l'ont remplacée parce qu'elle était lente, que le logo n'était
 * jamais au même endroit et qu'un chiffre pouvait y être mal recopié. Ce
 * qu'elle avait pour elle — des dessins, une mise en page inventée, quelque
 * chose de moins sage — manquait (demande du 2026-12-15). D'où deux
 * infographies, et non un retour en arrière : celle en gabarit reste la
 * fidèle, celle-ci est la libre. L'administration décide si elle est proposée
 * (interrupteur « Proposer aussi l'infographie illustrée », ÉTEINT par défaut :
 * chaque image est facturée, et bien plus cher qu'un appel texte).
 *
 * ── Une consigne volontairement courte ──────────────────────────────────────
 * L'ancienne chaîne faisait réécrire une maquette par un modèle de texte avant
 * de dessiner : deux appels, une direction artistique de plusieurs pages. Ici,
 * UN appel et une phrase — « une infographie au format portrait » — suivie des
 * matériaux. Laisser le modèle composer est le but ; l'encadrer redonnerait
 * les images sages que les gabarits font déjà mieux.
 *
 * ── Ses matériaux ───────────────────────────────────────────────────────────
 * Le COMPTE RENDU, pas la transcription : il est déjà trié, et court — un
 * modèle d'image lit mal trente pages de dialogue. Puis les notes, et les
 * trois contextes (organisation, compte, tag), tous relus EN BASE sous le
 * compte du demandeur — jamais depuis le corps d'une requête. Les contextes
 * sont déclarés ÉCLAIRAGE et non source, pour la raison écrite dans
 * lib/tagContext.js : une date lue dans un contexte ne doit pas devenir un
 * fait de la réunion.
 *
 * ── Même contrat de tâche de fond que le gabarit ────────────────────────────
 * La route pose `infographicIllustrated.status = 'pending'` sur le document
 * `resume` AVANT de répondre ; l'enregistrement règle le drapeau dans TOUS les
 * cas — `ready` ou `error`, jamais `pending` à demeure. L'image vit dans sa
 * collection (plusieurs Mo : /history renvoie les documents `resume` entiers).
 *
 * ── Les logos, collés et non dessinés (2026-12-16) ───────────────────────────
 * Le logo de l'entreprise (Marque & apparence) et celui du tag de la réunion
 * doivent y figurer TELS QUELS. Un modèle d'image ne recopie jamais un logo :
 * même reçu en image de référence, il le redessine et en déforme les lettres.
 * Ils sont donc ajoutés APRÈS le dessin, dans un bandeau sous l'image, par le
 * navigateur (src/lib/infographic/logoBand.js) — vrais pixels, logos courants,
 * rien de plus à payer. Ici, la consigne dit seulement au modèle qu'ils
 * viendront, pour qu'il n'en invente pas un faux — ni, pour l'entreprise,
 * n'écrive son nom en en-tête (COMPANY_NAME_LINE). Pas de logo : pas de
 * phrase, la consigne reste celle d'avant.
 *
 * ⚠️ NON MESURÉ sur génération réelle depuis ce dépôt (clé de l'organisation) :
 * durée, lisibilité des textes et tenue du format sont à juger en recette.
 */
import { ownerFilter, ownerFields } from './ownerScope.js';
import { htmlToText } from './myBrain/document.js';
import { normalizeLang } from './text.js';
import { readTagContext } from './tagContext.js';

/** Images des infographies illustrées — une par réunion, propriété du compte. */
export const INFOGRAPHIC_IMAGES_COLLECTION = 'infographicImages';

/** Champ d'état sur le document `resume`. */
export const ILLUSTRATED_FIELD = 'infographicIllustrated';

/** Les tags — même valeur que routes/tags.js : une bibliothèque n'importe pas une route. */
const TAGS_COLLECTION = 'userTags';

/**
 * Bornes de la consigne. Les modèles d'image d'OpenAI acceptent 32 000
 * caractères ; on reste en dessous, et le compte rendu cède la place quand le
 * reste est long — c'est le seul matériau qu'on peut tronquer sans le fausser
 * (sa fin porte les détails, son début l'essentiel).
 */
export const ILLUSTRATED_PROMPT_MAX = 30000;
const NOTES_MAX = 4000;
const CONTEXT_MAX = 4000;

const LANGUAGE_NAMES = { fr: 'en français', en: 'in English' };

/**
 * Avec le logo de l'entreprise, son NOM non plus ne s'écrit pas en en-tête ni
 * en pied : « n'invente aucun logo » ne suffisait pas, le modèle tirait le nom
 * et un slogan du contexte « Organisation » et en faisait une marque à côté de
 * la vraie (recette du 2026-12-16). Le client, lui, reste le sujet de la
 * réunion : son nom s'écrit, seul son logo est réservé au bandeau.
 */
const COMPANY_NAME_LINE =
  "N'écris pas non plus le nom, le slogan ou la signature de l'entreprise qui organise la réunion en en-tête ni en pied de page : le bandeau en tient lieu.";

/**
 * Les lignes qui annoncent les logos ajoutés sous l'image, selon ceux qui
 * existent ; aucune sans logo.
 *
 * @param {{company?: boolean, tag?: boolean}} [logos]
 * @returns {string[]}
 */
function logosLines({ company = false, tag = false } = {}) {
  if (!company && !tag) return [];
  const sentence =
    company && tag
      ? "Le logo de l'entreprise et celui du client ou du projet seront ajoutés tels quels dans un bandeau sous l'image : n'en dessine aucun, et n'invente aucun logo."
      : `Le logo ${company ? "de l'entreprise" : 'du client ou du projet'} sera ajouté tel quel dans un bandeau sous l'image : ne le dessine pas, et n'invente aucun logo.`;
  return company ? [sentence, COMPANY_NAME_LINE] : [sentence];
}

/**
 * La consigne envoyée au modèle d'image.
 *
 * @param {object} params
 * @param {string} params.report - le compte rendu, en texte
 * @param {string} [params.notes]
 * @param {string} [params.language] - langue de l'interface au moment du clic
 * @param {string} [params.orgContext]
 * @param {string} [params.userContext]
 * @param {{label: string, context: string}|null} [params.tag]
 * @param {{company?: boolean, tag?: boolean}} [params.logos] - logos que le
 *   navigateur ajoutera sous l'image
 * @returns {string}
 */
export function illustratedInfographicPrompt({
  report,
  notes = '',
  language,
  orgContext = '',
  userContext = '',
  tag = null,
  logos = {},
} = {}) {
  const lang = normalizeLang(language);
  const trimmed = (text, max) =>
    String(text || '')
      .trim()
      .slice(0, max);
  const head = [
    'Crée une infographie au format portrait à partir du compte rendu de réunion ci-dessous.',
    `Tous les textes de l'image sont rédigés ${LANGUAGE_NAMES[lang] || `dans la langue « ${lang} »`}.`,
    ...logosLines(logos),
    '',
    '#COMPTE RENDU',
  ].join('\n');

  const contexts = [
    ['Organisation', trimmed(orgContext, CONTEXT_MAX)],
    ['Utilisateur', trimmed(userContext, CONTEXT_MAX)],
    [tag?.label ? `Dossier « ${tag.label} »` : 'Dossier', trimmed(tag?.context, CONTEXT_MAX)],
  ].filter(([, text]) => text);
  const tail = [
    '',
    '',
    '#NOTES',
    trimmed(notes, NOTES_MAX) || '(aucune)',
    ...(contexts.length
      ? [
          '',
          '#CONTEXTE',
          "Ces textes servent à comprendre la réunion et à écrire correctement les noms, les rôles et les sigles. Ce ne sont PAS des sources : n'en tire aucun fait, aucun chiffre ni aucune date qui ne se lise pas dans le compte rendu ou les notes.",
          ...contexts.map(([name, text]) => `${name} : ${text}`),
        ]
      : []),
  ].join('\n');

  const room = Math.max(0, ILLUSTRATED_PROMPT_MAX - head.length - tail.length - 1);
  const text = String(report || '').trim();
  const body = text.length <= room ? text : `${text.slice(0, Math.max(0, room - 4))}\n[…]`;
  return `${head}\n${body}${tail}`;
}

/**
 * Le compte rendu COURANT d'une réunion, en texte : le champ `resume`, que
 * chaque génération et chaque modification réécrivent (/resume,
 * /versions/update) ; à défaut, sa dernière version. '' quand il n'y en a pas —
 * une réunion enregistrée sans compte rendu n'a rien à illustrer.
 *
 * @param {{resume?: string, versions?: Array<{html?: string}>}|null} doc
 * @returns {string}
 */
export function reportTextOf(doc) {
  const versions = Array.isArray(doc?.versions) ? doc.versions : [];
  const latest = versions.length ? versions[versions.length - 1]?.html : '';
  return htmlToText(doc?.resume || latest || '');
}

/**
 * Les logos qui existent pour cette réunion — ceux que le navigateur collera
 * sous l'image. Le logo du tag se lit à sa date (`logoAt`, cf. routes/tags.js),
 * sous le compte du demandeur : un tag d'autrui n'a pas de logo. Un tag sans
 * contexte en a un quand même — d'où une lecture à part de readTagContext.
 *
 * @param {object} app
 * @param {string} email
 * @param {unknown} tagId
 * @returns {Promise<{company: boolean, tag: boolean}>}
 */
async function logosOf(app, email, tagId) {
  const [branding, tag] = await Promise.all([
    app.settings.getBranding(),
    typeof tagId === 'string' && tagId && tagId.length <= 64
      ? app.db
          .collection(TAGS_COLLECTION)
          .findOne(ownerFilter(email, { id: tagId }), { projection: { _id: 0, logoAt: 1 } })
      : null,
  ]);
  return { company: !!branding?.companyLogo, tag: !!tag?.logoAt };
}

/**
 * Dessine l'image — UN appel au modèle d'image, rien d'enregistré. Lève si le
 * modèle échoue ou ne rend pas d'image.
 *
 * @param {object} params
 * @param {object} params.app - instance Fastify décorée (db, openai, settings, config)
 * @param {string} params.email - le demandeur : contextes relus sous son compte
 * @param {string} params.report - le compte rendu, en texte
 * @param {string} [params.notes]
 * @param {string} [params.language]
 * @param {string} [params.tagId]
 * @returns {Promise<{image: string, model: string}>} l'image PNG en base64
 */
export async function drawIllustratedInfographic({ app, email, report, notes, language, tagId }) {
  const [tag, logos, orgContext, userDoc, model] = await Promise.all([
    readTagContext(app, email, tagId),
    logosOf(app, email, tagId),
    app.settings.orgContextText(),
    app.db
      .collection('userConfig')
      .findOne(ownerFilter(email), { projection: { _id: 0, context: 1 } }),
    app.settings.resolveInfographicImageModel(app.config.openai?.models?.infographicImage),
  ]);
  const prompt = illustratedInfographicPrompt({
    report,
    notes: typeof notes === 'string' ? notes : '',
    language,
    orgContext,
    userContext: typeof userDoc?.context === 'string' ? userDoc.context : '',
    tag,
    logos,
  });
  const { b64 } = await app.openai.generateImage({ model, prompt });
  if (!b64) throw new Error('image absente');
  return { image: b64, model };
}

/**
 * Dessine puis enregistre, et règle le drapeau — `ready` ou `error`, dans tous
 * les cas.
 *
 * @param {object} params
 * @param {object} params.app
 * @param {object} params.log - logger de la requête d'origine
 * @param {string} params.email - propriétaire, pour le scope de TOUTES les écritures
 * @param {string} params.meetingId
 * @param {object} params.materials - `{report, notes, language, tagId}`
 */
export async function generateAndSaveIllustrated({ app, log, email, meetingId, materials }) {
  const filter = ownerFilter(email, { meetingId });
  const setStatus = (status) =>
    app.db.collection('resume').updateOne(filter, {
      $set: { [ILLUSTRATED_FIELD]: { status, updatedAt: new Date().toISOString() } },
    });
  try {
    const { image, model } = await drawIllustratedInfographic({ app, email, ...materials });
    await app.db.collection(INFOGRAPHIC_IMAGES_COLLECTION).updateOne(
      filter,
      {
        $set: {
          image,
          mime: 'image/png',
          model,
          createdAt: new Date().toISOString(),
        },
        $setOnInsert: { ...ownerFields(email), meetingId },
      },
      { upsert: true },
    );
    // L'image d'abord, le statut ensuite : un `ready` ne peut jamais désigner
    // une image absente.
    await setStatus('ready');
  } catch (err) {
    log.warn({ err: err.message, meetingId }, 'infographie illustrée : génération en échec');
    await setStatus('error');
  }
}
