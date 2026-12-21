/**
 * Arrivée depuis un portail : faut-il partir chez Google SANS afficher l'écran
 * de connexion ?
 *
 * Le cas servi : la personne vient de se connecter à un portail par Google,
 * puis clique l'icône de myBrief. Sa session Google est ouverte ; lui montrer
 * l'écran de connexion, puis le sélecteur de compte, c'est lui demander deux
 * fois ce qu'elle vient de faire.
 *
 * Trois décisions, et leur alternative écartée :
 *
 *   - OPT-IN par le lien : le portail ajoute `?sso=google` à l'adresse. Sans ce
 *     signal, rien ne change — une installation qui propose aussi le mot de
 *     passe ou Microsoft ne doit pas envoyer chez Google quiconque ouvre la
 *     page. Écarté : partir tout seul dès que Google est le seul mode affiché ;
 *     c'est le rebond automatique que l'écran de connexion a remplacé (cf.
 *     stores/auth.js, `initAuth`).
 *   - Google NATIF seulement (`/api/auth/google/start`). Le SSO du plugin
 *     Traefik n'est pas visé : il impose `prompt=consent` à Google, donc un
 *     clic de toute façon, et y partir tout seul rouvrirait la course des
 *     flux concurrents (documentations/AUTHENTIFICATION.md §7.1).
 *   - Une déconnexion ne bloque PAS le lien : cliquer l'icône du portail,
 *     c'est demander à entrer, et le signal est cette demande. Écarté, après
 *     l'avoir vécu sur une autre application : un témoin de déconnexion gardé
 *     dans le navigateur — après une seule déconnexion, chaque clic sur le
 *     portail ramenait à l'écran de connexion. Ce qui tient la déconnexion
 *     est ailleurs : le signal est lu une fois par chargement et retiré de
 *     l'adresse, donc rien ne repart tant qu'on ne revient pas du portail.
 *
 * Fonctions PURES : elles décident, elles n'agissent pas (lecture de l'adresse,
 * navigation et stockage vivent dans stores/auth.js).
 */

/** Paramètre du lien du portail, et sa seule valeur reconnue. */
export const SSO_PARAM = 'sso';
export const SSO_GOOGLE = 'google';

/** Départ sans clic du flux Google natif (cf. services/api/lib/auth/silentStart.js). */
export const SILENT_GOOGLE_START = '/api/auth/google/start?silent=1';

/**
 * Paramètres qui disent que l'écran de connexion a quelque chose à MONTRER :
 * un échec revenu de l'IdP, un lien de réinitialisation, une reconnexion déjà
 * tentée. Partir chez Google effacerait le message — et, pour un échec,
 * bouclerait.
 */
const BLOCKING_PARAMS = ['error', 'error_description', 'reset', '_reauth', '_reauth_failed'];

/**
 * Signal du portail porté par l'adresse.
 * @param {string} search - `location.search`
 * @returns {'google'|''}
 */
export function readSsoSignal(search) {
  const params = new URLSearchParams(search || '');
  if (params.get(SSO_PARAM) !== SSO_GOOGLE) return '';
  return BLOCKING_PARAMS.some((name) => params.has(name)) ? '' : SSO_GOOGLE;
}

/**
 * La même query, sans le signal : il est lu une fois, puis retiré de l'adresse
 * — un rechargement ou un favori ne doit pas le rejouer. Rendue TELLE QUELLE
 * quand elle ne le porte pas : l'appelant compare pour savoir s'il réécrit.
 * @param {string} search
 * @returns {string} `''` ou `?a=b`
 */
export function stripSsoSignal(search) {
  const params = new URLSearchParams(search || '');
  if (!params.has(SSO_PARAM)) return search || '';
  params.delete(SSO_PARAM);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * Où partir sans clic, ou `null` pour afficher l'écran de connexion.
 * @param {{signal?: string, capabilities?: {googleEnabled?: boolean}}} context
 *   - `signal` : rendu par readSsoSignal ;
 *   - `capabilities` : GET /api/auth/config — Google doit être réellement
 *     proposé par l'installation.
 * @returns {string|null}
 */
export function silentSsoTarget({ signal, capabilities } = {}) {
  if (signal !== SSO_GOOGLE) return null;
  if (capabilities?.googleEnabled !== true) return null;
  return SILENT_GOOGLE_START;
}
