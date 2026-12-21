/**
 * Départ SANS CLIC d'un flux de connexion — décision pure, testée en table.
 *
 * Le cas servi : une personne arrive depuis un portail qui l'a déjà fait passer
 * par Google. L'écran de connexion voit le signal du portail (`?sso=google`,
 * cf. src/utils/silentSso.js) et part sur `…/google/start?silent=1` ; l'URL
 * d'autorisation ne porte alors AUCUN `prompt`, et Google rend la main sans
 * rien afficher quand il n'a qu'une session et que l'application est déjà
 * autorisée. Il affiche encore ce qu'il doit (choix entre plusieurs comptes,
 * première autorisation) : c'est une requête ordinaire, pas un `prompt=none`,
 * qui échouerait là où un clic suffit.
 *
 * Ce qui ne change pas : sans `silent=1`, le départ garde `select_account`
 * (cf. lib/auth/oidcClient.js) — le bouton de l'écran de connexion laisse
 * toujours choisir son compte, sur toutes les installations.
 *
 * Trois issues :
 *   - `manual`  : comportement historique, `prompt=select_account` ;
 *   - `silent`  : aucun `prompt` ;
 *   - `refused` : `silent=1` demandé par autre chose qu'une navigation de page.
 *     L'appelant renvoie alors vers l'écran de connexion, jamais vers l'IdP :
 *     un `fetch` suivrait la redirection sans que personne ne la voie.
 */

/**
 * Une vraie navigation de page ? `Sec-Fetch-Mode: navigate` quand le navigateur
 * l'envoie ; à défaut (navigateurs anciens), un `Accept` qui demande du HTML —
 * ce qu'un `fetch` ou un `<img>` ne fait pas.
 * @param {{method?: string, headers?: Record<string, string|string[]|undefined>}} req
 * @returns {boolean}
 */
export function isPageNavigation({ method, headers } = {}) {
  if (String(method || '').toUpperCase() !== 'GET') return false;
  const mode = String(headers?.['sec-fetch-mode'] || '')
    .trim()
    .toLowerCase();
  if (mode) return mode === 'navigate';
  return String(headers?.accept || '')
    .toLowerCase()
    .includes('text/html');
}

/**
 * @param {{provider?: {silentStart?: boolean}, query?: object, method?: string,
 *          headers?: object}} context
 * @returns {'manual'|'silent'|'refused'}
 */
export function silentStartMode({ provider, query, method, headers } = {}) {
  // Opt-in strict : la valeur exacte, sur un fournisseur qui le permet. Tout le
  // reste est le départ de toujours.
  if (query?.silent !== '1' || provider?.silentStart !== true) return 'manual';
  return isPageNavigation({ method, headers }) ? 'silent' : 'refused';
}
