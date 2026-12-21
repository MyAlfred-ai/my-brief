/**
 * Flux OIDC partagé par tous les fournisseurs du registre (lib/auth/providers.js).
 *
 * Les deux routes sont des NAVIGATIONS top-level, pas des appels fetch : elles
 * répondent donc par des redirections, jamais par du JSON. Les échecs partent
 * vers `/signin?error=<slug>`, que l'écran de connexion traduit.
 *
 * À l'arrivée, l'utilisateur reçoit une session NATIVE (cookie `mybrief_sess`),
 * identique à celle d'une connexion par mot de passe : un seul type de session
 * à révoquer, à expirer et à router — quel que soit le fournisseur.
 */
import { createRateLimiter } from '../../lib/auth/rateLimit.js';
import { publicOrigin } from '../../lib/auth/originCheck.js';
import { setSessionCookie } from '../../lib/auth/cookies.js';
import { OAUTH_STATE_COOKIE } from '../../lib/auth/oauthState.js';
import {
  createStateCookie,
  endpointsFor,
  startOAuth,
  consumeState,
  exchangeForProfile,
} from '../../lib/auth/oauthFlow.js';
import { isDomainAllowed } from '../../lib/auth/domains.js';
import { normalizeEmail } from '../../lib/repositories/users.js';
import { isProviderUsable } from '../../lib/auth/providers.js';
import { safeNext } from '../../lib/auth/safeNext.js';
import { silentStartMode } from '../../lib/auth/silentStart.js';

const signInUrl = (error) => (error ? `/signin?error=${encodeURIComponent(error)}` : '/');

/**
 * Comptes déjà présents sous l'une des adresses du profil, dans l'ordre des
 * claims (cf. `emailsOf` dans lib/auth/providers.js).
 * @param {object} users - dépôt des utilisateurs
 * @param {string[]} emails
 * @returns {Promise<object[]>}
 */
async function existingAccounts(users, emails) {
  const accounts = [];
  for (const email of emails) {
    const doc = await users.findByEmailLower(normalizeEmail(email));
    if (doc) accounts.push(doc);
  }
  return accounts;
}

/**
 * Liaison conditionnelle (cf. users.linkEntraId). Une violation de l'index
 * unique — cette identité vient d'être posée sur un AUTRE compte — vaut un
 * refus de liaison, pas une erreur serveur.
 * @returns {Promise<boolean>}
 */
async function linkEntraId(users, emailLower, entraId) {
  try {
    return await users.linkEntraId(emailLower, entraId);
  } catch (err) {
    if (err?.code === 11000) return false;
    throw err;
  }
}

/**
 * Démarrage du flux : redirige vers l'IdP.
 * @param {import('fastify').FastifyInstance} app
 * @param {object} provider - entrée de PROVIDERS
 */
export function createStartHandler(app, provider) {
  const byIp = createRateLimiter(app.config.rateLimits.ssoStartByIp);
  app.addHook('onClose', async () => byIp.stop());
  const stateCookie = createStateCookie(app, OAUTH_STATE_COOKIE);

  return async function start(req, reply) {
    const check = byIp.hit(req.ip || 'unknown');
    if (!check.allowed) return reply.redirect(signInUrl('too_many_attempts'), 302);

    // Départ sans clic (`?silent=1`) : réservé aux navigations de page. Refusé,
    // il mène à l'écran de connexion — sans le signal du portail, donc sans
    // nouveau départ automatique — et jamais chez l'IdP.
    const mode = silentStartMode({
      provider,
      query: req.query,
      method: req.method,
      headers: req.headers,
    });
    if (mode === 'refused') return reply.redirect('/signin', 302);

    const settings = await app.settings.get();
    if (!isProviderUsable(provider.id, settings)) {
      return reply.redirect(signInUrl(provider.errors.disabled), 302);
    }
    const conf = settings[provider.id];

    let endpoints;
    try {
      endpoints = await endpointsFor(provider, conf);
    } catch (err) {
      // Découverte injoignable et pas de repli (Entra) : sans endpoints, on ne
      // sait pas où envoyer l'utilisateur.
      req.log?.error({ err, provider: provider.id }, 'découverte OIDC en échec');
      return reply.redirect(signInUrl(provider.errors.failed), 302);
    }

    const url = await startOAuth(app, req, reply, {
      cookie: stateCookie,
      flow: provider.id,
      clientId: conf.clientId,
      redirectUri: `${publicOrigin(req, app.config)}${provider.callbackPath}`,
      endpoints,
      scopes: provider.scopes,
      // Où revenir après connexion — le flux mobile s'en sert pour reprendre son
      // `/auth/mobile/start`. Validé ici, stocké en base, jamais transmis à l'IdP.
      next: safeNext(req.query?.next),
      // Sans clic : aucun `prompt`. Sinon `undefined`, c'est-à-dire le défaut
      // `select_account` de buildAuthorizationUrl.
      prompt: mode === 'silent' ? '' : undefined,
    });
    return reply.redirect(url, 302);
  };
}

/**
 * Retour de l'IdP : vérifie, échange, ouvre la session.
 * @param {import('fastify').FastifyInstance} app
 * @param {object} provider - entrée de PROVIDERS
 */
export function createCallbackHandler(app, provider) {
  const stateCookie = createStateCookie(app, OAUTH_STATE_COOKIE);

  return async function callback(req, reply) {
    const query = req.query || {};

    // L'utilisateur a refusé l'autorisation, ou l'IdP a rejeté la requête.
    if (query.error) {
      stateCookie.clear(reply);
      const slug =
        query.error === 'access_denied' ? provider.errors.cancelled : provider.errors.failed;
      return reply.redirect(signInUrl(slug), 302);
    }

    // Triple contrôle du state + marqueur de fournisseur — cf. lib/auth/oauthFlow.js.
    const checked = await consumeState(app, req, reply, {
      cookie: stateCookie,
      flow: provider.id,
      state: query.state,
      code: query.code,
    });
    if (!checked.ok) return reply.redirect(signInUrl(provider.errors.stateMismatch), 302);
    const { pending } = checked;

    const settings = await app.settings.get();
    if (!isProviderUsable(provider.id, settings)) {
      return reply.redirect(signInUrl(provider.errors.disabled), 302);
    }
    const conf = settings[provider.id];

    let profile;
    let idClaims;
    try {
      const endpoints = await endpointsFor(provider, conf);
      ({ profile, idClaims } = await exchangeForProfile({
        code: query.code,
        conf,
        pending,
        endpoints,
      }));
    } catch (err) {
      req.log?.error({ err, provider: provider.id }, 'échec du flux OIDC');
      return reply.redirect(signInUrl(provider.errors.failed), 302);
    }

    // Identité stable (Entra seulement, cf. `identityOf` dans
    // lib/auth/providers.js) : id_token EXIGÉ, venu de l'autorité configurée.
    // Sans elle, rien ne prouve qui est la personne. Google : adresses
    // attestées par `email_verified` (cf. requireVerifiedEmail).
    let entraId = null;
    let attested = true;
    if (provider.identityOf) {
      const identity = provider.identityOf(idClaims, conf, profile);
      if (!identity) {
        req.log?.warn(
          { provider: provider.id },
          "id_token absent ou hors de l'autorité configurée",
        );
        return reply.redirect(signInUrl(provider.errors.failed), 302);
      }
      ({ entraId, attested } = identity);
    }

    const emails = provider.emailsOf(profile);
    if (!emails.length || (provider.requireVerifiedEmail && profile?.email_verified === false)) {
      return reply.redirect(signInUrl(provider.errors.email), 302);
    }

    // Entra : l'identité d'abord. Le compte déjà lié à cet `oid` est CELUI de
    // la personne, quelles que soient les adresses qu'elle présente aujourd'hui.
    const linked = entraId ? await app.users.findByEntraId(entraId) : null;
    const accounts = await existingAccounts(app.users, emails);
    // Un seul compte désactivé suffit : c'est la décision d'un administrateur
    // sur cette personne, sous quelque adresse qu'elle se présente. Jugé AVANT
    // toute liaison : un compte désactivé ne reçoit jamais d'identité.
    if ([linked, ...accounts].some((account) => account?.disabled)) {
      return reply.redirect(signInUrl('account_disabled'), 302);
    }
    // Plusieurs comptes : celui de la première adresse qui en a un, dans l'ordre
    // des claims. L'adresse email passant d'abord, une personne qui avait déjà
    // un compte sous elle retrouve celui-là.
    let doc = linked || accounts[0];

    // Pas encore de compte lié à cette identité, et des adresses que l'annuaire
    // n'atteste pas (autorité ouverte, sans `xms_edov`) : n'importe quel
    // annuaire Microsoft peut les déclarer. Elles ne lient ni ne créent rien —
    // pas même sur un domaine autorisé, que l'adresse ne prouve pas. Un
    // administrateur crée ou lie le compte.
    if (!linked && !attested) {
      req.log?.warn(
        { provider: provider.id },
        'adresse Entra non attestée : ni liaison ni création',
      );
      return reply.redirect(signInUrl(provider.errors.unverified), 302);
    }
    const picture = provider.pictureOf(profile);

    // Première connexion Entra sur un compte existant, retrouvé par adresse :
    // on le lie — sauf s'il appartient déjà à une AUTRE identité Entra. Une
    // adresse réattribuée (départ, homonyme, alias) ne doit pas ouvrir le
    // compte de l'ancien titulaire.
    if (entraId && doc && doc.entraId !== entraId) {
      const won = !doc.entraId && (await linkEntraId(app.users, doc.emailLower, entraId));
      // Perdu : soit une connexion simultanée de la MÊME personne vient de poser
      // le champ (on la laisse passer), soit le compte est à quelqu'un d'autre.
      if (!won && (await app.users.findByEmailLower(doc.emailLower))?.entraId !== entraId) {
        req.log?.warn({ provider: provider.id }, 'compte déjà lié à une autre identité Entra');
        return reply.redirect(signInUrl(provider.errors.conflict), 302);
      }
    }

    if (!doc) {
      // Pas d'inscription libre : seul un domaine explicitement autorisé donne
      // droit à la création automatique. Liste vide ⇒ personne (cf. lib/auth/domains.js).
      const email = emails.find((candidate) => isDomainAllowed(candidate, settings.allowedDomains));
      if (!email) return reply.redirect(signInUrl('domain_not_allowed'), 302);
      doc = await app.users.create({
        email,
        name: profile.name || undefined,
        role: 'user',
        authProvider: provider.id,
        picture,
        ...(entraId ? { entraId } : {}),
      });
    } else {
      if (!(doc.authProviders || []).includes(provider.id)) {
        await app.users.addAuthProvider(doc.emailLower, provider.id);
      }
      // À chaque connexion : la photo change chez l'IdP sans nous prévenir.
      if (picture && picture !== doc.picture) await app.users.setPicture(doc.emailLower, picture);
    }

    const { token } = await app.sessions.create(doc.emailLower, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      provider: provider.id,
    });
    setSessionCookie(reply, token, {
      maxAgeMs: app.sessions.ttlMs,
      secure: app.config.cookieSecure,
    });
    // `pending.next` a été validé au départ du flux et n'a pas quitté la base :
    // on le revalide quand même, la base n'étant pas un périmètre de confiance
    // pour une redirection.
    return reply.redirect(safeNext(pending.next), 302);
  };
}
