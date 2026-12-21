/**
 * Témoins d'envoi — le champ `delivery` d'une réunion (collection `resume`).
 *
 * La liste des réunions affiche, à côté du titre, une enveloppe cochée quand
 * le résumé est parti par mail et un dossier coché quand il a été déposé ; à
 * la couleur du tag quand c'est SA règle qui a choisi les destinataires ou le
 * dossier (src/components/DeliveryMarks.svelte).
 *
 * ── Pourquoi un champ sur la réunion ──────────────────────────────────────
 * Rien d'autre ne le sait. Le journal des envois (mailLog.js) ne connaît pas la
 * réunion — c'est une piste d'audit purgée à 90 jours, pas un état — et les
 * dépôts ne sont tracés nulle part. Conséquence assumée : les réunions envoyées
 * avant ce champ restent sans témoin, rien ne permet de les rattraper.
 *
 * ── Ce qui est écrit ───────────────────────────────────────────────────────
 * Le DERNIER envoi et le DERNIER dépôt, après succès seulement : un échec est
 * déjà dit par la notification, et un témoin allumé sur un échec mentirait des
 * semaines durant. Seul le résumé compte — c'est lui, le compte rendu qu'on
 * envoie au client.
 *
 * `tagId` n'est posé que si la règle du tag a RÉELLEMENT servi : la liste du
 * tag pour le mail (et pas un envoi dont le relais SMTP a retiré les tiers),
 * le dossier du tag pour le dépôt.
 */
import { ownerFilter } from '../ownerScope.js';

/** Types de document dont l'envoi allume un témoin. */
export const DELIVERY_KINDS = ['summary'];

/**
 * Témoin d'un envoi réussi, d'après le résultat de `executeEmail`.
 *
 * @param {{recipients: {to: string[]}, via: string, recipientsSource: string,
 *   tagId?: string|null, degraded?: string|null}} result
 * @param {Date} [at]
 * @returns {{at: Date, to: string[], via: string, tagId: string|null, degraded: boolean}}
 */
export function emailDelivery(result, at = new Date()) {
  const degraded = !!result.degraded;
  return {
    at,
    to: result.recipients.to,
    via: result.via,
    // Dégradé, le mail n'est parti qu'au titulaire : la liste du tag n'a PAS
    // servi, même si c'est elle qu'on avait résolue.
    tagId: !degraded && result.recipientsSource === 'tag' ? result.tagId || null : null,
    degraded,
  };
}

/**
 * Témoin d'un dépôt réussi, d'après le résultat de `executeStore`.
 *
 * @param {{provider: string, folderPath?: string, driveName?: string,
 *   folderSource: string, tagId?: string|null}} result
 * @param {Date} [at]
 * @returns {{at: Date, provider: string, folder: string, driveName: string, tagId: string|null}}
 */
export function storageDelivery(result, at = new Date()) {
  return {
    at,
    provider: result.provider,
    // Le chemin RÉELLEMENT écrit, pas celui des réglages (cf. executeStore).
    folder: result.folderPath || '',
    driveName: result.driveName || '',
    tagId: result.folderSource === 'tag' ? result.tagId || null : null,
  };
}

/**
 * Pose le témoin `channel` sur la réunion du document, sous le scope du
 * demandeur.
 *
 * Jamais d'upsert : `ownerFilter` est un `$or`, un document créé n'aurait pas
 * d'appartenance — et un `meetingId` inconnu ne doit rien créer.
 *
 * N'échoue JAMAIS vers l'appelant : le mail est parti, le fichier déposé ;
 * faire échouer la réponse ferait croire le contraire à l'utilisateur.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{user: {email: string}, document: {kind: string, meetingId?: string},
 *   channel: 'email'|'storage', entry: object,
 *   log?: {warn: Function}}} params
 * @returns {Promise<object|null>} le témoin écrit, ou null s'il n'y avait
 *   rien à marquer (autre type, pas de réunion, réunion d'un autre, erreur)
 */
export async function recordDelivery(app, { user, document, channel, entry, log }) {
  if (!DELIVERY_KINDS.includes(document.kind) || !document.meetingId) return null;
  try {
    const res = await app.db
      .collection('resume')
      .updateOne(ownerFilter(user.email, { meetingId: document.meetingId }), {
        $set: { [`delivery.${channel}`]: entry },
      });
    return res.matchedCount ? entry : null;
  } catch (err) {
    log?.warn({ err: err.message, channel }, "témoin d'envoi non enregistré");
    return null;
  }
}
