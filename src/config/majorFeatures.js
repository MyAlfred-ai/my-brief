/**
 * Nouveautés MAJEURES — la fenêtre « Quoi de neuf » montrée UNE fois à chaque
 * compte, avec un schéma animé (components/news/FeatureNews.svelte). Même
 * principe que MIA (src/Changelog/MajorFeatures.php du dépôt myLLM).
 *
 * Le problème résolu : « Quoi de neuf ? » (le numéro de version, en bas à
 * droite) liste tout et attend qu'on vienne le chercher. Une fonctionnalité
 * entière — vos réunions lues par MIA — passait inaperçue de qui ne clique
 * jamais ce numéro.
 *
 * Trois règles :
 *
 *  1. MAJEURE = UNE FONCTIONNALITÉ ENTIÈRE QUI ARRIVE. Chaque entrée porte
 *     l'identifiant d'une entrée de NOUVEAUTES.md marquée `majeure: oui`
 *     (testé dans les deux sens) : le fichier dit ce qui est majeur, ce
 *     catalogue dit comment le présenter (schéma, deux phrases, où aller) et
 *     à qui.
 *  2. ON NE MONTRE QUE CE QUE LA PERSONNE PEUT UTILISER (`audience`) : vos
 *     réunions dans MIA, à qui le serveur MCP est ouvert ; à l'administrateur,
 *     ouvert ou non — c'est lui qui l'ouvre.
 *  3. UNE SEULE FOIS, PAR COMPTE (routes/featureNews.js, jamais le
 *     navigateur) : vue sur l'ordinateur, la fenêtre ne revient pas sur le
 *     téléphone.
 *
 * Qui voit quoi (`planFeatureNews`, pure) : une nouveauté publiée APRÈS la
 * création du compte (un compte neuf découvre tout), depuis moins de
 * MAX_AGE_DAYS jours, au plus MAX_POPUP par fenêtre — les plus récentes ; les
 * autres sont comptées vues avec elles, pour ne pas revenir au chargement
 * suivant.
 *
 * Les textes vivent dans uiText.featureNews.items[<id>], FR et EN.
 */

/** Nouveautés au plus dans une même fenêtre (côte à côte). */
export const MAX_POPUP = 3;

/** Au-delà, une nouveauté n'est plus « nouvelle » pour qui revient. */
export const MAX_AGE_DAYS = 90;

/**
 * @typedef {object} FeatureTarget
 * @property {'config'|'admin'} panel - panneau à ouvrir (stores/panels.js)
 * @property {string} section          - sa page
 * @property {string} variant          - texte à montrer : clé de uiText.featureNews.items[id].texts
 */

/**
 * @typedef {object} MajorFeature
 * @property {string} id     - identifiant de l'entrée de NOUVEAUTES.md (`majeure: oui`)
 * @property {string} date   - jour de publication, AAAA-MM-JJ (celui de src/whats-new.json)
 * @property {string} schema - schéma animé (FeatureNews.svelte, SCHEMAS)
 * @property {(viewer: {isAdmin: boolean, conditions: Record<string, boolean>}) => FeatureTarget|null} audience
 *   où aller et quel texte, ou null : pas pour cette personne
 */

/** @type {MajorFeature[]} — de la plus récente à la plus ancienne. */
export const MAJOR_FEATURES = [
  // Décision produit (2026-12-18) : vos réunions lues par MIA est une
  // nouveauté majeure, présentée par une fenêtre animée comme sur MIA.
  {
    id: 'serveur-mcp-assistants',
    date: '2026-12-18',
    schema: 'mcp-mia',
    audience({ isAdmin, conditions }) {
      // L'administrateur l'ouvre : il va sur sa page, ouverte ou non.
      if (isAdmin) {
        return { panel: 'admin', section: 'mcp', variant: conditions.mcp ? 'adminOpen' : 'admin' };
      }
      // Les autres : seulement s'ils peuvent s'en servir.
      if (conditions.mcp) return { panel: 'config', section: 'mcp', variant: 'user' };
      return null;
    },
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** AAAA-MM-JJ → minuit UTC, en ms ; NaN si illisible. */
function dayStart(isoDay) {
  return Date.parse(`${String(isoDay).slice(0, 10)}T00:00:00Z`);
}

/**
 * Les nouveautés à montrer maintenant, et toutes celles à compter vues.
 *
 * @param {object} p
 * @param {MajorFeature[]} [p.catalog]
 * @param {string[]} p.seen                         - déjà vues par ce compte
 * @param {string|null} p.since                     - création du compte (ISO) ; inconnue : tout est nouveau
 * @param {boolean} p.isAdmin
 * @param {Record<string, boolean>} p.conditions    - réglages d'organisation (GET /api/feature-news)
 * @param {Date} [p.now]
 * @returns {{show: Array<MajorFeature & {target: FeatureTarget}>, pending: string[]}}
 */
export function planFeatureNews({
  catalog = MAJOR_FEATURES,
  seen = [],
  since = null,
  isAdmin = false,
  conditions = {},
  now = new Date(),
}) {
  const seenSet = new Set(seen);
  const today = now.getTime();
  const created = since ? Date.parse(since) : NaN;
  const eligible = [];
  for (const feature of catalog) {
    if (seenSet.has(feature.id)) continue;
    const published = dayStart(feature.date);
    if (Number.isNaN(published) || published > today) continue;
    if (today - published > MAX_AGE_DAYS * DAY_MS) continue;
    // Compte créé le jour de la publication ou après : rien de « nouveau ».
    if (!Number.isNaN(created) && created >= published) continue;
    const target = feature.audience({ isAdmin, conditions });
    if (!target) continue;
    eligible.push({ ...feature, target });
  }
  eligible.sort((a, b) => dayStart(b.date) - dayStart(a.date));
  return { show: eligible.slice(0, MAX_POPUP), pending: eligible.map((f) => f.id) };
}
