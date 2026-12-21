/**
 * Moteurs de rendu de l'infographie ILLUSTRÉE proposables à l'administration
 * (lib/infographicIllustrated.js) — le modèle qui DESSINE l'image.
 *
 * ⚠️ À ne pas confondre avec `config.openai.models.infographic` : celui-là est
 * le modèle TEXTE qui écrit le contenu de l'infographie en gabarit ; celui-ci
 * dessine l'autre. Deux infographies, deux modèles.
 *
 * ── Ce qui est proposé, et pourquoi ─────────────────────────────────────────
 * Relevé dans la documentation d'OpenAI le 2026-12-15. Les quatre modèles
 * passent par `/images/generations`, au même tarif au jeton (5 $ le million de
 * jetons de texte lus, 30 $ le million de jetons d'image dessinés) :
 *
 *   modèle                  ce qu'en dit OpenAI
 *   ──────────────────────  ───────────────────────────────────────────────
 *   gpt-image-2.5-flare     « fast, high-quality everyday image generation »
 *                           ← défaut, inchangé
 *   gpt-image-2.6-flare     le même palier, génération suivante
 *   gpt-image-2.5-sunburst  « detailed visual work », le palier haut
 *   gpt-image-2.6-sunburst  idem, génération suivante
 *
 * Jusqu'au 2026-12-15 seul Flare 2.5 était à l'écran, les autres n'étant
 * atteignables que par `OPENAI_MODEL_INFOGRAPHIC_IMAGE` : « proposer un choix
 * qu'aucune mesure n'éclaire » ne servait à rien tant que l'image était LA
 * seule infographie. Elle est devenue une option que l'administrateur allume
 * en connaissance de cause ; il a demandé à choisir son moteur, 2.6 compris.
 * Le défaut, lui, ne bouge pas : rien n'a été mesuré qui justifie de le
 * changer sous les installations existantes.
 *
 * ⚠️ AUCUN DE CES MODÈLES N'EST MESURÉ CHEZ NOUS (clé et facturation de
 * l'organisation) : durée, lisibilité du lettrage et tenue du format portrait
 * se jugent en recette, en redessinant une réunion connue avec chacun.
 *
 * ── Ce qui n'est PAS proposé ────────────────────────────────────────────────
 * Parmi les fournisseurs dont l'installation a déjà une clé :
 *   - MISTRAL sait dessiner, mais par un outil d'agent (`image_generation` de
 *     l'Agents API v1 : créer un agent, ouvrir une conversation, télécharger
 *     le fichier) que sa documentation annonce « about to be deprecated » et
 *     range sous « Deprecated ». Ni le format (le portrait est un choix de
 *     produit) ni le prix à l'image n'y sont documentés, et le fournisseur
 *     tiers qui dessine appose sa marque sur l'image. Écarté le 2026-12-15 :
 *     bâtir sur une API en fin de vie, sans format ni prix, ferait une option
 *     qu'on ne sait ni chiffrer ni tenir. À rouvrir si Mistral publie une
 *     route d'image stable.
 *   - SPEECHMATICS et ASSEMBLYAI ne font que de la voix : aucune API d'image.
 * `INFOGRAPHIC_IMAGE_PROVIDERS` existe pour qu'un fournisseur de plus soit une
 * entrée, pas une refonte — même forme que `SUMMARY_PROVIDERS`.
 *
 * ── Liste FERMÉE côté écran ─────────────────────────────────────────────────
 * `/images/generations` accepterait n'importe quelle chaîne et ne répondrait
 * qu'au dessin, en tâche de fond : l'infographie finirait en `error` sans que
 * l'administrateur qui a saisi la coquille ne voie quoi que ce soit.
 *
 * `gpt-image-2` — en service du 2026-09-02 au 2026-09-16 — n'est plus proposé :
 * OpenAI le coupe le 2027-02-10. Un choix enregistré avant est TRADUIT à la
 * résolution (RETIRED_INFOGRAPHIC_IMAGE_MODELS), comme pour la transcription.
 *
 * Le FORMAT reste fixe (1024 × 1536, cf. lib/openai.js) : la page portrait est
 * un choix de produit, et les quatre modèles l'acceptent.
 */

/** Modèle utilisé tant qu'aucun autre n'est choisi. */
export const DEFAULT_INFOGRAPHIC_IMAGE_MODEL = 'gpt-image-2.5-flare';

/** Identifiants acceptés, dans l'ordre d'affichage de l'écran d'administration. */
export const INFOGRAPHIC_IMAGE_MODELS = [
  'gpt-image-2.5-flare',
  'gpt-image-2.6-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.6-sunburst',
];

/**
 * Qui dessine, modèle par modèle : l'écran sait quelle clé chaque modèle
 * demande. Tous chez OpenAI aujourd'hui (cf. l'en-tête pour Mistral).
 * @type {Record<string, 'openai'>}
 */
export const INFOGRAPHIC_IMAGE_PROVIDERS = Object.fromEntries(
  INFOGRAPHIC_IMAGE_MODELS.map((id) => [id, 'openai']),
);

/**
 * Modèles retirés par OpenAI → leur remplaçant, pour un choix ENREGISTRÉ avant
 * le retrait. Sans cette table, ce choix serait une valeur hors liste, ignorée
 * en silence : l'écran montrerait un autre modèle sans dire pourquoi. La date
 * de coupure vient de lib/retiredModels.js, qui fait foi.
 */
export const RETIRED_INFOGRAPHIC_IMAGE_MODELS = {
  'gpt-image-2': 'gpt-image-2.5-flare',
};

/**
 * @param {string} id
 * @returns {boolean}
 */
export function isInfographicImageModel(id) {
  return INFOGRAPHIC_IMAGE_MODELS.includes(id);
}

/**
 * Modèle effectif, sa provenance, et le modèle retiré qu'il remplace le cas
 * échéant : celui de l'administration, sinon celui de l'environnement, sinon
 * le défaut.
 *
 * Même arbitrage que la RÉDACTION (lib/summaryModels.js) et non que la
 * transcription : une valeur d'ENVIRONNEMENT hors liste est CONSERVÉE. C'est la
 * porte de sortie de l'administrateur système — une génération plus récente
 * que cette version, un déploiement Azure — sans attendre une version de
 * l'application. Ce qui est
 * refusé, c'est ce qui vient de l'ÉCRAN : là, la liste est la seule source.
 * Un modèle retiré, lui, n'arrive jamais par l'environnement : lib/config.js
 * l'a déjà vidé (lib/retiredModels.js).
 *
 * Une valeur ENREGISTRÉE hors liste est ignorée (base éditée à la main) : elle
 * ferait échouer toutes les infographies de l'installation, en tâche de fond.
 * Un modèle retiré enregistré est traduit en son remplaçant, et le dit.
 *
 * @param {string} [stored] - valeur enregistrée en administration
 * @param {string} [envModel] - OPENAI_MODEL_INFOGRAPHIC_IMAGE, déjà résolu par lib/config.js
 * @returns {{model: string, source: 'settings'|'env'|'default', retiredFrom: string|null}}
 */
export function describeInfographicImageModel(stored, envModel) {
  if (isInfographicImageModel(stored))
    return { model: stored, source: 'settings', retiredFrom: null };
  if (Object.hasOwn(RETIRED_INFOGRAPHIC_IMAGE_MODELS, stored || '')) {
    return {
      model: RETIRED_INFOGRAPHIC_IMAGE_MODELS[stored],
      source: 'settings',
      retiredFrom: stored,
    };
  }
  const env = String(envModel || '').trim();
  if (env) return { model: env, source: 'env', retiredFrom: null };
  return { model: DEFAULT_INFOGRAPHIC_IMAGE_MODEL, source: 'default', retiredFrom: null };
}

/**
 * @param {string} [stored] - valeur enregistrée en administration
 * @param {string} [envModel] - OPENAI_MODEL_INFOGRAPHIC_IMAGE, déjà résolu par lib/config.js
 * @returns {string}
 */
export function resolveInfographicImageModel(stored, envModel) {
  return describeInfographicImageModel(stored, envModel).model;
}
