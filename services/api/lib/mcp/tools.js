/**
 * Outils du serveur MCP — ce qu'un assistant (MIA, Claude, ChatGPT…) peut
 * demander à MyBrief. LECTURE SEULE : aucun outil n'écrit, ne supprime ni
 * n'envoie quoi que ce soit.
 *
 *   list_tags        les tags du compte et le nombre de réunions de chacun
 *   list_meetings    les réunions, filtrées par tag, période ou titre
 *   search_meetings  ce qui a été DIT (transcription) ou ÉCRIT (compte rendu,
 *                    notes) — un extrait par endroit trouvé
 *   get_meeting      une réunion : compte rendu, notes, actions, contexte du tag
 *   get_transcript   sa transcription, par morceaux
 *
 * Tout passe par `ownerFilter(email)` : l'email est celui du PROPRIÉTAIRE DU
 * JETON (routes/mcp.js), jamais une valeur fournie par l'assistant. Aucun
 * argument ne devient un filtre Mongo sans avoir été réduit à une chaîne ou à
 * un nombre (règle dure n°8) — un objet y deviendrait un opérateur.
 *
 * Les réglages de l'administration retirent ce qu'elle n'expose pas : sans les
 * transcriptions, `get_transcript` disparaît de la liste et la recherche ne
 * les parcourt plus ; sans les comptes rendus, `get_meeting` ne rend plus ni
 * compte rendu, ni notes, ni actions.
 *
 * Les descriptions sont écrites pour le MODÈLE qui choisit l'outil : en
 * français (les réunions le sont), avec ce qu'il faut pour enchaîner — un
 * `meetingId` rendu par l'une se passe à l'autre.
 *
 * Le compte rendu, stocké en HTML, est rendu en Markdown par le convertisseur
 * de l'envoi à myBrain (lib/myBrain/document.js) : même structure gardée
 * (titres, puces, tableaux), une seule conversion à maintenir.
 */
import { ownerFilter } from '../ownerScope.js';
import {
  excerptsAll,
  foldedPattern,
  SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS,
} from '../meetingSearch.js';
import { htmlToText } from '../myBrain/document.js';
import { isLegacyActionPlaceholder } from '../notesActions.js';

const MEETINGS = 'resume';
const TAGS = 'userTags';

/** Ce que la liste lit d'une réunion : jamais la transcription ni le HTML. */
const LIGHT_PROJECTION = {
  _id: 0,
  meetingId: 1,
  title: 1,
  tagId: 1,
  lastConnecion: 1,
  lastConnection: 1,
  meetingStartTime: 1,
  now: 1,
  meetingDuration: 1,
  status: 1,
  language: 1,
  template: 1,
  transcriptionChars: 1,
  'versions.generatedAt': 1,
};

export const LIST_LIMIT_MAX = 100;
export const LIST_LIMIT_DEFAULT = 25;
export const SEARCH_RESULTS_MAX = 30;
export const SEARCH_RESULTS_DEFAULT = 10;
/** Extraits par réunion et par source : assez pour juger, pas toute la réunion. */
export const EXCERPTS_PER_SOURCE = 3;
/** Documents parcourus par une recherche, avant tri par date. */
const SEARCH_SCAN_MAX = 200;
export const TRANSCRIPT_CHUNK_DEFAULT = 20_000;
export const TRANSCRIPT_CHUNK_MIN = 1_000;
export const TRANSCRIPT_CHUNK_MAX = 50_000;
/** Un compte rendu au-delà est coupé : 100 000 caractères, c'est déjà 40 pages. */
const SUMMARY_MAX = 100_000;
const NOTES_MAX = 30_000;

/**
 * Erreur d'usage d'un outil : rendue à l'assistant comme RÉSULTAT en erreur
 * (`isError`), avec un message qui lui dit quoi corriger — pas comme une panne.
 */
export class ToolInputError extends Error {}

// ── Arguments ───────────────────────────────────────────────────────────────

/** Chaîne facultative, bornée ; tout autre type = absent. */
function text(value, max = 200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Entier borné ; absent ou illisible → `fallback`. */
function int(value, { min, max, fallback }) {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/**
 * Borne de période : `AAAA-MM-JJ` (journée entière, en UTC) ou date ISO.
 * `end` : une date seule vaut jusqu'à la fin de ce jour.
 */
function dateBound(value, { end = false, name }) {
  const raw = text(value, 40);
  if (!raw) return null;
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const date = new Date(dayOnly ? `${raw}T00:00:00.000Z` : raw);
  if (Number.isNaN(date.getTime())) {
    throw new ToolInputError(`« ${name} » doit être une date AAAA-MM-JJ ou ISO 8601.`);
  }
  if (dayOnly && end) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function meetingIdOf(args) {
  const id = text(args?.meetingId, 64);
  if (!id)
    throw new ToolInputError(
      '« meetingId » est requis (rendu par list_meetings ou search_meetings).',
    );
  return id;
}

// ── Lecture ─────────────────────────────────────────────────────────────────

/**
 * Date de la réunion, celle qu'affiche « Mes réunions » : `lastConnecion`
 * (faute héritée de n8n), puis ses replis — cf. routes/meetings.js.
 */
function meetingDate(doc) {
  for (const raw of [doc.lastConnecion, doc.lastConnection, doc.meetingStartTime, doc.now]) {
    if (!raw) continue;
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

/**
 * Plus récente d'abord, sans soustraction : deux réunions sans date lisible
 * donneraient `-Infinity - -Infinity` = NaN (même raison que GET /history).
 * @param {{date: Date|null}} a
 * @param {{date: Date|null}} b
 */
function byDateDesc(a, b) {
  const ta = a.date ? a.date.getTime() : -Infinity;
  const tb = b.date ? b.date.getTime() : -Infinity;
  return ta === tb ? 0 : tb > ta ? 1 : -1;
}

function durationMinutes(seconds) {
  const value = Number(seconds);
  return Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value / 60)) : null;
}

async function loadTags(app, email) {
  return app.db
    .collection(TAGS)
    .find(ownerFilter(email))
    .project({ _id: 0, id: 1, label: 1, color: 1, context: 1 })
    .toArray();
}

/**
 * Le tag désigné par l'assistant : son identifiant, ou son nom (casse et
 * accents ignorés), ou un nom qui le contient sans ambiguïté.
 */
function findTag(tags, value) {
  const wanted = text(value, 120);
  if (!wanted) return null;
  const byId = tags.find((t) => t.id === wanted);
  if (byId) return byId;
  const pattern = foldedPattern(wanted);
  const exact = tags.filter((t) => new RegExp(`^${pattern}$`, 'i').test(String(t.label || '')));
  if (exact.length === 1) return exact[0];
  const partial = tags.filter((t) => new RegExp(pattern, 'i').test(String(t.label || '')));
  if (partial.length === 1) return partial[0];
  const names = tags.map((t) => t.label).filter(Boolean);
  const hint = names.length
    ? ` Tags existants : ${names.join(', ')}.`
    : ' Ce compte n’a aucun tag.';
  throw new ToolInputError(
    partial.length > 1
      ? `Plusieurs tags correspondent à « ${wanted} » (${partial.map((t) => t.label).join(', ')}) : préciser.`
      : `Aucun tag « ${wanted} ».${hint}`,
  );
}

function tagView(tag) {
  return tag ? { id: tag.id, label: tag.label } : null;
}

/** Une réunion telle que la liste et la recherche la présentent. */
function meetingSummary(doc, tagsById) {
  const date = meetingDate(doc);
  return {
    meetingId: doc.meetingId,
    title: doc.title || '',
    date: date ? date.toISOString() : null,
    durationMinutes: durationMinutes(doc.meetingDuration),
    tag: tagView(doc.tagId ? tagsById.get(doc.tagId) : null),
    status: doc.status === 'recording' ? 'recording' : 'ended',
    summaries: Array.isArray(doc.versions) ? doc.versions.length : 0,
    transcriptChars: Number(doc.transcriptionChars) || 0,
    language: doc.language || null,
  };
}

/**
 * Les réunions du compte qui passent les filtres, les plus récentes d'abord —
 * filtrées en JavaScript : les dates anciennes (n8n) n'ont pas toutes la même
 * écriture, un `$gte` sur une chaîne en manquerait. Le volume d'un compte
 * (quelques centaines de réunions) se parcourt sans peine, comme le fait déjà
 * GET /history.
 */
async function filteredMeetings(app, email, { tag, from, to, titleQuery }) {
  const filter = tag ? ownerFilter(email, { tagId: tag.id }) : ownerFilter(email);
  const docs = await app.db.collection(MEETINGS).find(filter).project(LIGHT_PROJECTION).toArray();
  const titleRe = titleQuery ? new RegExp(foldedPattern(titleQuery), 'i') : null;
  return docs
    .map((doc) => ({ doc, date: meetingDate(doc) }))
    .filter(({ doc, date }) => {
      if (from && (!date || date < from)) return false;
      if (to && (!date || date >= to)) return false;
      if (titleRe && !titleRe.test(String(doc.title || ''))) return false;
      return true;
    })
    .sort(byDateDesc)
    .map(({ doc }) => doc);
}

/** Actions visibles d'une réunion, sans les textes de remplacement d'autrefois. */
function actionsOf(list) {
  const clean = (v) => {
    const s = String(v ?? '').trim();
    return s && !isLegacyActionPlaceholder(s) ? s : '';
  };
  return (Array.isArray(list) ? list : [])
    .filter((a) => a && typeof a === 'object' && a.show !== false)
    .map((a) => ({
      title: clean(a.title || a.text),
      description: clean(a.description),
      owner: clean(a.owner || a.assignee),
      dueDate: clean(a.dueDate),
    }))
    .filter((a) => a.title || a.description);
}

function bounded(value, max) {
  const s = String(value || '');
  return s.length > max ? `${s.slice(0, max)}\n\n[… coupé à ${max} caractères]` : s;
}

// ── Outils ──────────────────────────────────────────────────────────────────

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

const dateProps = {
  from: {
    type: 'string',
    description: 'Début de période inclus : AAAA-MM-JJ (UTC) ou date ISO 8601.',
  },
  to: {
    type: 'string',
    description: 'Fin de période incluse : AAAA-MM-JJ (toute la journée, UTC) ou date ISO 8601.',
  },
};
const tagProp = {
  tag: {
    type: 'string',
    description: 'Tag : son identifiant ou son nom (casse et accents ignorés). Voir list_tags.',
  },
};

/**
 * @typedef {object} McpContext
 * @property {object} app      - l'application Fastify (db)
 * @property {string} email    - propriétaire du jeton
 * @property {{transcripts: boolean, summaries: boolean}} settings
 */

/** @type {Array<{name: string, title: string, description: string, inputSchema: object, annotations: object, needs?: 'transcripts'|'summaries', run: (ctx: McpContext, args: object) => Promise<object>}>} */
const TOOLS = [
  {
    name: 'list_tags',
    title: 'Tags de réunion',
    description:
      'Liste les tags (classeurs) de l’utilisateur : identifiant, nom, contexte du projet ou du ' +
      'client que le tag range, et nombre de réunions. Une réunion porte au plus un tag.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
    async run({ app, email }) {
      const [tags, docs] = await Promise.all([
        loadTags(app, email),
        app.db
          .collection(MEETINGS)
          .find(ownerFilter(email))
          .project({ _id: 0, tagId: 1 })
          .toArray(),
      ]);
      const counts = new Map();
      let untagged = 0;
      for (const doc of docs) {
        if (doc.tagId) counts.set(doc.tagId, (counts.get(doc.tagId) || 0) + 1);
        else untagged += 1;
      }
      return {
        tags: tags
          .map((t) => ({
            id: t.id,
            label: t.label,
            context: t.context || '',
            meetingCount: counts.get(t.id) || 0,
          }))
          .sort((a, b) => String(a.label).localeCompare(String(b.label), 'fr')),
        untaggedMeetings: untagged,
      };
    },
  },
  {
    name: 'list_meetings',
    title: 'Réunions',
    description:
      'Liste les réunions de l’utilisateur, des plus récentes aux plus anciennes : identifiant ' +
      '(meetingId), titre, date (ISO, UTC), durée, tag, nombre de comptes rendus. Filtres ' +
      'facultatifs : tag, période, mots du titre. Pour chercher dans ce qui a été dit ou écrit, ' +
      'utiliser search_meetings ; pour lire une réunion, get_meeting.',
    inputSchema: {
      type: 'object',
      properties: {
        ...tagProp,
        ...dateProps,
        titleContains: {
          type: 'string',
          description: 'Mots contenus dans le titre (casse et accents ignorés).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: LIST_LIMIT_MAX,
          description: `Nombre de réunions rendues (défaut ${LIST_LIMIT_DEFAULT}).`,
        },
        offset: { type: 'integer', minimum: 0, description: 'Réunions à sauter (pagination).' },
      },
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run({ app, email }, args) {
      const tags = await loadTags(app, email);
      const tag = findTag(tags, args.tag);
      const from = dateBound(args.from, { name: 'from' });
      const to = dateBound(args.to, { end: true, name: 'to' });
      const limit = int(args.limit, { min: 1, max: LIST_LIMIT_MAX, fallback: LIST_LIMIT_DEFAULT });
      const offset = int(args.offset, { min: 0, max: 1_000_000, fallback: 0 });
      const titleQuery = text(args.titleContains, SEARCH_MAX_CHARS);
      const docs = await filteredMeetings(app, email, { tag, from, to, titleQuery });
      const tagsById = new Map(tags.map((t) => [t.id, t]));
      const page = docs.slice(offset, offset + limit);
      return {
        total: docs.length,
        offset,
        nextOffset: offset + page.length < docs.length ? offset + page.length : null,
        meetings: page.map((doc) => meetingSummary(doc, tagsById)),
      };
    },
  },
  {
    name: 'search_meetings',
    title: 'Rechercher dans les réunions',
    description:
      'Cherche un mot ou une expression dans les réunions de l’utilisateur — titre, ' +
      'transcription (ce qui a été dit) et compte rendu ou notes (ce qui a été écrit) — et rend, ' +
      'pour chaque réunion trouvée, les extraits où il apparaît. Casse et accents ignorés ; ' +
      'l’expression est cherchée telle quelle (pas de ET/OU) : préférer un mot ou deux. ' +
      'Filtres facultatifs : tag, période, endroit (`in`).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: SEARCH_MIN_CHARS,
          maxLength: SEARCH_MAX_CHARS,
          description: 'Mot ou expression cherché.',
        },
        in: {
          type: 'string',
          enum: ['all', 'transcript', 'summary', 'title'],
          description:
            'Où chercher : all (défaut), transcript (ce qui a été dit), summary (compte rendu ' +
            'et notes), title.',
        },
        ...tagProp,
        ...dateProps,
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: SEARCH_RESULTS_MAX,
          description: `Nombre de réunions rendues (défaut ${SEARCH_RESULTS_DEFAULT}).`,
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run({ app, email, settings }, args) {
      const query = text(args.query, SEARCH_MAX_CHARS + 1);
      if (query.length < SEARCH_MIN_CHARS || query.length > SEARCH_MAX_CHARS) {
        throw new ToolInputError(
          `« query » doit faire entre ${SEARCH_MIN_CHARS} et ${SEARCH_MAX_CHARS} caractères.`,
        );
      }
      const where = ['all', 'transcript', 'summary', 'title'].includes(args.in) ? args.in : 'all';
      const inTranscript = settings.transcripts && (where === 'all' || where === 'transcript');
      const inSummary = settings.summaries && (where === 'all' || where === 'summary');
      const inTitle = where === 'all' || where === 'title';
      if (!inTranscript && !inSummary && !inTitle) {
        throw new ToolInputError(
          'Cet endroit n’est pas consultable : l’administration de MyBrief ne l’expose pas.',
        );
      }
      const tags = await loadTags(app, email);
      const tag = findTag(tags, args.tag);
      const from = dateBound(args.from, { name: 'from' });
      const to = dateBound(args.to, { end: true, name: 'to' });
      const limit = int(args.limit, {
        min: 1,
        max: SEARCH_RESULTS_MAX,
        fallback: SEARCH_RESULTS_DEFAULT,
      });

      const pattern = foldedPattern(query);
      const match = { $regex: pattern, $options: 'i' };
      const fields = [];
      if (inTitle) fields.push({ title: match });
      if (inTranscript) fields.push({ transcription: match });
      if (inSummary) fields.push({ resume: match }, { notes: match });
      // Les filtres de tag et de période se résolvent sur la liste légère :
      // la recherche ne parcourt que les réunions retenues.
      const scoped = tag || from || to;
      const ids = scoped
        ? (await filteredMeetings(app, email, { tag, from, to })).map((d) => d.meetingId)
        : null;
      if (ids && ids.length === 0) return { query, total: 0, results: [] };

      const projection = {
        ...LIGHT_PROJECTION,
        ...(inTranscript ? { transcription: 1 } : {}),
        ...(inSummary ? { resume: 1, notes: 1 } : {}),
      };
      const docs = await app.db
        .collection(MEETINGS)
        .find({
          $and: [
            ownerFilter(email),
            { $or: fields },
            ...(ids ? [{ meetingId: { $in: ids } }] : []),
          ],
        })
        // Les plus récemment écrites d'abord : au-delà du plafond, ce sont
        // les plus anciennes qui manquent, pas des réunions au hasard.
        .sort({ now: -1 })
        .project(projection)
        .limit(SEARCH_SCAN_MAX)
        .toArray();

      const tagsById = new Map(tags.map((t) => [t.id, t]));
      const titleRe = new RegExp(pattern, 'i');
      const results = docs
        .map((doc) => {
          const matches = [];
          if (inTitle && titleRe.test(String(doc.title || ''))) {
            matches.push({ source: 'title', excerpt: doc.title });
          }
          const add = (source, value) => {
            for (const e of excerptsAll(value, pattern, EXCERPTS_PER_SOURCE)) {
              matches.push({ source, excerpt: e.text });
            }
          };
          if (inTranscript) add('transcript', doc.transcription);
          if (inSummary) {
            add('summary', htmlToText(doc.resume));
            add('notes', doc.notes);
          }
          return { doc, matches, date: meetingDate(doc) };
        })
        .filter((r) => r.matches.length > 0)
        .sort(byDateDesc);
      return {
        query,
        total: results.length,
        results: results.slice(0, limit).map(({ doc, matches }) => ({
          ...meetingSummary(doc, tagsById),
          matches,
        })),
      };
    },
  },
  {
    name: 'get_meeting',
    title: 'Lire une réunion',
    description:
      'Rend une réunion : titre, date, durée, tag et son contexte, compte rendu (Markdown), ' +
      'notes et actions (responsable, échéance), et la taille de sa transcription — à lire ' +
      'avec get_transcript.',
    inputSchema: {
      type: 'object',
      properties: {
        meetingId: {
          type: 'string',
          description: 'Identifiant rendu par list_meetings ou search_meetings.',
        },
      },
      required: ['meetingId'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    async run({ app, email, settings }, args) {
      const meetingId = meetingIdOf(args);
      const doc = await app.db.collection(MEETINGS).findOne(ownerFilter(email, { meetingId }), {
        projection: { _id: 0, transcription: 0, 'versions.html': 0 },
      });
      if (!doc) throw new ToolInputError(`Aucune réunion « ${meetingId} » pour cet utilisateur.`);
      const tags = await loadTags(app, email);
      const tag = doc.tagId ? tags.find((t) => t.id === doc.tagId) : null;
      const out = {
        ...meetingSummary(doc, new Map(tag ? [[tag.id, tag]] : [])),
        tag: tag ? { id: tag.id, label: tag.label, context: tag.context || '' } : null,
        template: doc.template || null,
        summaryVersions: (Array.isArray(doc.versions) ? doc.versions : []).map((v) => ({
          id: v?.id || null,
          template: v?.template || null,
          generatedAt: v?.generatedAt || null,
        })),
      };
      if (settings.summaries) {
        out.summary = bounded(htmlToText(doc.resume), SUMMARY_MAX) || null;
        out.notes = bounded(String(doc.notes || '').trim(), NOTES_MAX) || null;
        out.actions = actionsOf(doc.actions);
      } else {
        out.summary = null;
        out.notice = 'Comptes rendus, notes et actions ne sont pas exposés par l’administration.';
      }
      if (settings.transcripts) {
        out.transcript = {
          chars: Number(doc.transcriptionChars) || 0,
          read: 'get_transcript',
        };
      }
      return out;
    },
  },
  {
    name: 'get_transcript',
    title: 'Lire une transcription',
    description:
      'Rend la transcription d’une réunion (« Personne : ce qui a été dit », une prise de ' +
      'parole par ligne), par morceaux : passer `offset` = `nextOffset` du morceau précédent ' +
      'pour lire la suite ; `nextOffset` nul = fin.',
    inputSchema: {
      type: 'object',
      properties: {
        meetingId: { type: 'string', description: 'Identifiant de la réunion.' },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Position de départ, en caractères (défaut 0).',
        },
        maxChars: {
          type: 'integer',
          minimum: TRANSCRIPT_CHUNK_MIN,
          maximum: TRANSCRIPT_CHUNK_MAX,
          description: `Taille du morceau, en caractères (défaut ${TRANSCRIPT_CHUNK_DEFAULT}).`,
        },
      },
      required: ['meetingId'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    needs: 'transcripts',
    async run({ app, email }, args) {
      const meetingId = meetingIdOf(args);
      const doc = await app.db.collection(MEETINGS).findOne(ownerFilter(email, { meetingId }), {
        projection: { _id: 0, meetingId: 1, title: 1, transcription: 1 },
      });
      if (!doc) throw new ToolInputError(`Aucune réunion « ${meetingId} » pour cet utilisateur.`);
      const full = String(doc.transcription || '');
      const offset = int(args.offset, { min: 0, max: full.length, fallback: 0 });
      const size = int(args.maxChars, {
        min: TRANSCRIPT_CHUNK_MIN,
        max: TRANSCRIPT_CHUNK_MAX,
        fallback: TRANSCRIPT_CHUNK_DEFAULT,
      });
      let end = Math.min(full.length, offset + size);
      // Coupe à la dernière fin de ligne du morceau : une prise de parole
      // n'est coupée en deux que si elle dépasse à elle seule le morceau.
      if (end < full.length) {
        const lastBreak = full.lastIndexOf('\n', end);
        if (lastBreak > offset) end = lastBreak + 1;
      }
      return {
        meetingId,
        title: doc.title || '',
        totalChars: full.length,
        offset,
        nextOffset: end < full.length ? end : null,
        text: full.slice(offset, end),
      };
    },
  },
];

/**
 * Les outils offerts, selon ce que l'administration expose — sans leur
 * implémentation, dans la forme de `tools/list`.
 * @param {{transcripts: boolean, summaries: boolean}} settings
 */
export function listTools(settings) {
  return TOOLS.filter((t) => !t.needs || settings[t.needs]).map(
    ({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }),
  );
}

/**
 * L'outil nommé, s'il est offert avec ces réglages.
 * @returns {(typeof TOOLS)[number]|null}
 */
export function findTool(name, settings) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool || (tool.needs && !settings[tool.needs])) return null;
  return tool;
}
