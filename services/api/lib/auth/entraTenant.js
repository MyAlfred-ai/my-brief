/**
 * Autorité Entra configurée, et contrôle de l'id_token qui en revient.
 *
 * ── Autorité libre, sécurité portée par l'identité ─────────────────────────
 * La même app registration (et donc la même URL de découverte) sert le LOGIN
 * et le CONNECTEUR Microsoft (mail, OneDrive — cf. lib/connections/providers.js).
 * Une instance de démonstration doit pouvoir relier l'Outlook d'un prospect :
 * il lui faut une autorité ouverte (`organizations`, `common`). L'autorité est
 * donc un réglage libre : un tenant par son GUID, ou `organizations`, `common`,
 * `consumers`.
 *
 * Une autorité ouverte laisse entrer N'IMPORTE QUEL annuaire Microsoft — y
 * compris celui qu'un attaquant crée en dix minutes, où il choisit librement
 * l'adresse `email` et le `preferred_username` de ses comptes. Le login ne se
 * fie donc plus à l'adresse que si elle est ATTESTÉE (cf. entraIdFromClaims) :
 * tenant précis configuré, ou claim `xms_edov` (domaine de l'adresse vérifié
 * par son annuaire). Sinon l'adresse ne sert ni à lier un compte existant, ni
 * à en créer un (cf. routes/auth/ssoFlow.js). Seule l'identité `<tid>:<oid>`,
 * elle, vaut toujours.
 *
 * Un nom de domaine (`contoso.onmicrosoft.com`) désigne bien un tenant, mais
 * l'id_token ne porte que son GUID (`tid`) : impossible de comparer — refusé.
 *
 * ── Pourquoi v2.0 seulement ────────────────────────────────────────────────
 * L'émetteur attendu est celui de l'endpoint v2.0
 * (`https://login.microsoftonline.com/<tid>/v2.0`) ; l'endpoint v1 émet sous
 * `sts.windows.net`, que rien dans le dépôt n'a jamais configuré. L'accepter
 * ouvrirait un second format d'émetteur pour personne.
 *
 * ── Ce qui n'est PAS contrôlé ici ──────────────────────────────────────────
 * La signature : le jeton arrive directement du token endpoint, sur TLS (cf.
 * readIdTokenClaims dans lib/auth/oidcClient.js). L'audience : déjà filtrée
 * par readIdTokenClaims, qui rend `{}` pour un jeton destiné à une autre
 * application — `{}` échoue ici faute de `tid`.
 */

/** Clouds Microsoft acceptés : public et US Government. */
const ENTRA_HOSTS = ['login.microsoftonline.com', 'login.microsoftonline.us'];

/** Autorités multi-tenant : n'épinglent aucun annuaire. */
const OPEN_TENANTS = ['organizations', 'common', 'consumers'];

const GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const GUID_RE = new RegExp(`^${GUID}$`, 'i');
const DISCOVERY_PATH_RE = new RegExp(
  `^/(${GUID}|${OPEN_TENANTS.join('|')})/v2\\.0/\\.well-known/openid-configuration$`,
  'i',
);

/** Tolérance d'horloge sur `exp` : le serveur et Entra ne sont jamais parfaitement à l'heure. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Autorité d'une URL de découverte Entra.
 *
 * Le seul juge de « Entra est-il configuré » : réglages d'administration,
 * amorçage depuis l'environnement, registre des fournisseurs (login ET
 * connecteur) passent tous par lui.
 *
 * @param {unknown} discoveryUrl
 * @returns {{host: string, tenant: string, precise: boolean}|null} `tenant` en
 *   minuscules ; `precise` = un GUID (un seul annuaire). `null` pour tout le
 *   reste : nom de domaine, autre hôte, v1, paramètres…
 */
export function entraAuthorityOf(discoveryUrl) {
  let url;
  try {
    url = new URL(String(discoveryUrl || '').trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.port || !ENTRA_HOSTS.includes(host)) return null;
  if (url.search || url.hash || url.username || url.password) return null;
  const match = DISCOVERY_PATH_RE.exec(url.pathname);
  if (!match) return null;
  const tenant = match[1].toLowerCase();
  return { host, tenant, precise: GUID_RE.test(tenant) };
}

/** `xms_edov` : Microsoft le publie en booléen, en nombre ou en chaîne selon les jetons. */
const isTrueClaim = (value) => value === true || value === 1 || value === '1';

/**
 * Identité Entra d'un id_token, si — et seulement si — il vient bien de
 * l'autorité configurée.
 *
 * Contrôles : `tid` est un GUID, `iss` = émetteur v2.0 de CE `tid` sur le même
 * cloud que la découverte, et — autorité précise — `tid` = tenant configuré ;
 * `exp` non dépassé (tolérance d'horloge), `oid` présent. Un `sub` de
 * `userinfo` différent de celui du jeton désigne une autre personne : refus,
 * sinon les adresses de l'une seraient rattachées à l'objet de l'autre.
 *
 * @param {object} claims - cf. readIdTokenClaims (`{}` si absent ou illisible)
 * @param {string} discoveryUrl - réglage `entra.discoveryUrl`
 * @param {{profile?: object, now?: number}} [opts] - `profile` : réponse userinfo
 * @returns {{entraId: string, attested: boolean}|null} `entraId` =
 *   `"<tid>:<oid>"` ; `attested` = les adresses du profil peuvent servir de clé
 *   de compte (cf. en-tête). `null` au moindre écart.
 */
export function entraIdFromClaims(claims, discoveryUrl, { profile = null, now = Date.now() } = {}) {
  const configured = entraAuthorityOf(discoveryUrl);
  if (!configured || !claims || typeof claims !== 'object') return null;
  const { tenant, host, precise } = configured;

  const tid = String(claims.tid || '').toLowerCase();
  if (!GUID_RE.test(tid)) return null;
  if (precise && tid !== tenant) return null;
  if (String(claims.iss || '').toLowerCase() !== `https://${host}/${tid}/v2.0`) return null;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now - CLOCK_SKEW_MS) return null;
  if (typeof claims.oid !== 'string' || !claims.oid.trim()) return null;
  if (profile?.sub && claims.sub !== profile.sub) return null;

  return {
    entraId: `${tid}:${claims.oid.trim().toLowerCase()}`,
    attested: precise || isTrueClaim(claims.xms_edov),
  };
}
