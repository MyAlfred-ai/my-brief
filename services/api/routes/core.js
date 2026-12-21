/**
 * Routes cœur : /init, /ping, /health, /logout.
 */
import { requireEmail } from '../lib/identity.js';
import { checkDatabase } from '../lib/health.js';
import { normalizeEmail, SERVED_ACCOUNT } from '../lib/repositories/users.js';
import { DEFAULT_GROUP_ID } from '../lib/repositories/groups.js';
import { clearSessionCookie } from '../lib/auth/cookies.js';
import { authModeOf, authProviderOf } from '../lib/auth/resolve.js';
import { LOGOUT_BODY_LIMIT } from '../lib/authPlugin.js';

export default function coreRoutes(app) {
  /**
   * Bootstrap utilisateur — appelé à chaque ouverture de l'app.
   * Upsert du compte (collection `user`) et renvoi de l'identité au frontend.
   * `lastConnecion` (faute de frappe d'origine) est le nom de champ historique
   * en base — conservé partout (cf. src/utils/historyTitle.js).
   *
   * ⚠️ Mise à jour PARTIELLE, jamais un remplacement : ce handler tourne à
   * chaque ouverture de l'app, et un findOneAndReplace effacerait `passwordHash`
   * et `role` à chaque fois — le compte se retrouverait sans mot de passe et
   * rétrogradé sans que rien ne le signale.
   *
   * `name` est en $setOnInsert : un renommage fait depuis l'administration doit
   * survivre à la prochaine ouverture de l'app (avant, il était réécrit avec la
   * partie locale de l'email).
   */
  app.get('/init', async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return;
    const now = new Date().toISOString();
    const emailLower = normalizeEmail(email);
    // Photo publiée par le plugin OIDC (en-tête X-User-Picture) : recopiée sur
    // le compte, pour survivre à une connexion ultérieure par mot de passe.
    // Une session native la lit déjà sur le compte — rien à réécrire.
    const headerPicture = req.user?.source === 'headers' ? req.user.picture : '';
    // Le filtre vise le compte SERVI : un doublon inerte de même adresse (cf.
    // SERVED_ACCOUNT) passé devant lui dans l'ordre naturel recevait sinon le
    // `$set: { emailLower }`, refusé par l'index unique — /init tombait en 500
    // et l'utilisateur était déconnecté à chaque ouverture. Sans compte servi,
    // l'upsert crée le compte comme avant (`email` vient de l'égalité).
    await app.db.collection('user').updateOne(
      { email, ...SERVED_ACCOUNT },
      {
        $set: {
          emailLower,
          lastConnecion: now,
          updatedAt: now,
          ...(headerPicture ? { picture: headerPicture } : {}),
        },
        $setOnInsert: {
          name: email.split('@')[0],
          role: 'user',
          disabled: false,
          authProviders: [req.user?.source === 'session' ? 'password' : 'oidc'],
          mustChangePassword: false,
          // Un compte créé par sa première connexion naît dans le groupe par
          // défaut, comme un compte créé par l'administration.
          groupIds: [DEFAULT_GROUP_ID],
          createdAt: now,
        },
      },
      { upsert: true },
    );
    // Relecture après l'upsert : le nom affiché est celui du document (donc
    // celui qu'un admin a pu poser), pas le `name` de l'en-tête OIDC — c'était
    // déjà la partie locale de l'email qui était renvoyée avant.
    const doc = await app.users.findByEmailLower(emailLower);
    return {
      email,
      name: doc?.name || email.split('@')[0],
      role: doc?.role || req.user?.role || 'user',
      // Le frontend s'en sert pour savoir s'il doit déconnecter via /api/auth/logout
      // (session native) ou via le RP-logout OIDC de Traefik, et s'il peut
      // proposer un changement de mot de passe (cf. lib/auth/resolve.js).
      authMode: authModeOf(req.user),
      // Raffinement d'`authMode` : quel fournisseur exactement (Google, Entra,
      // mot de passe…). Le frontend en tire l'avatar affiché.
      authProvider: authProviderOf(req.user),
      // Photo de l'avatar ; vide ⇒ initiales.
      picture: doc?.picture || req.user?.picture || '',
      mustChangePassword: !!doc?.mustChangePassword,
      // Les groupes du compte, nom et couleur compris : c'est ce que le menu
      // de compte affiche, et l'utilisateur n'a pas accès aux routes
      // d'administration pour traduire des identifiants.
      groups: await app.groups.forUser(doc),
      // Droits tenus des groupes (cf. `rightsOf`) : la case « Générer une
      // infographie » en dépend, avec l'interrupteur général de la rubrique Modèles IA
      // que l'écran lit dans les capacités de l'installation.
      rights: await app.groups.rightsForUser(doc),
      // Minutes de réunion restantes ce mois-ci (cf. lib/quota.js) : l'écran
      // les montre en bas à gauche dès l'ouverture, sans second appel.
      quota: await app.quota.statusFor({ email, doc }),
      lastConnecion: now,
    };
  });

  /**
   * Sonde de vivacité — appelée toutes les 2 min par le frontend pour détecter
   * la perte de session (exclue du gestionnaire d'échec, cf. httpErrorHandler).
   */
  app.get('/ping', async () => ({ ok: true }));

  /**
   * Santé pour la supervision (myMonitor) : la base répond-elle ? Format du
   * brouillon IETF `application/health+json` ; 503 quand elle ne répond pas,
   * avec un corps exploitable — la supervision lit le corps, pas le code.
   *
   * PUBLIQUE et avare : ni identité exigée (un superviseur n'a pas de compte),
   * ni cause détaillée — l'erreur du pilote nommerait l'hôte interne de la
   * base. Elle part dans le journal de l'API, pas dans la réponse.
   *
   * Ce n'est PAS le HEALTHCHECK Docker, qui reste sur /ping : Traefik retire
   * les conteneurs « unhealthy » de ses routes, et une base en panne ferait
   * alors tomber tout /api sur le catch-all du SPA (du HTML en 200).
   */
  app.get('/health', async (req, reply) => {
    const db = await checkDatabase(app.db);
    reply.header('cache-control', 'no-store').type('application/health+json; charset=utf-8');
    const mongo = { status: db.status, observedValue: db.ms, observedUnit: 'ms' };
    if (db.status === 'pass') {
      return { status: 'pass', checks: { 'mongo:responseTime': [mongo] } };
    }
    req.log.warn(
      { err: db.err, reason: db.reason, ms: db.ms },
      'santé : la base ne répond pas (/api/health)',
    );
    const output = db.reason === 'timeout' ? 'base muette' : 'base injoignable';
    reply.code(503);
    return {
      status: 'fail',
      error: 'db_unavailable',
      checks: { 'mongo:responseTime': [{ ...mongo, output }] },
    };
  });

  /**
   * Logo de l'ENTREPRISE, pour l'en-tête des infographies — à tout compte
   * connecté, et à lui seul : la sonde publique /api/auth/config porte déjà
   * le logo de l'application à chaque démarrage, et la page de connexion n'a
   * pas l'usage de celui-ci. Lu à la demande, quand une infographie
   * s'affiche (src/stores/companyLogo.js). Vide = non renseigné : le
   * frontend pose alors le logo de l'application à sa place.
   */
  app.get('/branding/company-logo', async (req, reply) => {
    const email = requireEmail(req, reply);
    if (!email) return;
    const branding = await app.settings.getBranding();
    return { companyLogo: branding.companyLogo || '' };
  });

  /**
   * Déconnexion. Historiquement un no-op : la session était le cookie OIDC géré
   * par Traefik (web) ou le JWT local (mobile), il n'y avait rien à fermer ici.
   * Elle détruit désormais la session native si la requête en porte une —
   * l'appel best-effort du frontend (App.svelte) n'a pas eu à changer.
   */
  app.post('/logout', { bodyLimit: LOGOUT_BODY_LIMIT }, async (req, reply) => {
    if (req.user?.sessionToken) {
      await app.sessions.destroy(req.user.sessionToken);
      clearSessionCookie(reply, { secure: app.config.cookieSecure });
    }
    reply.code(204).send();
  });
}
