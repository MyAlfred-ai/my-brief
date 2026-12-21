/**
 * Témoins d'envoi — ce que la liste des réunions affiche à côté du titre.
 *
 * Le serveur pose `delivery.email` / `delivery.storage` sur la réunion APRÈS
 * un envoi ou un dépôt réussi du résumé, et le rend dans la réponse pour que la
 * ligne s'allume sans recharger la liste. Ce qui compte ici :
 *
 *   - `tagId` dit si la règle du TAG a choisi les destinataires ou le dossier —
 *     c'est la couleur de l'icône ;
 *   - rien n'est écrit pour un échec, une transcription, un envoi sans réunion
 *     ou la réunion de quelqu'un d'autre.
 */
import { describe, it, expect } from 'vitest';
import { buildTestApp, identityHeaders, userDoc, createFakeDriveStore } from './helpers.js';

const USER = 'moi@client.fr';
const DEFAUT = 'equipe@client.fr';
const ACME = 'dg@acme.com';
const MEETING = 'm-1';
const TAG = 'tag-acme';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const SUMMARY = { kind: 'summary', title: 'Point client', content: '<p>x</p>', lang: 'fr' };

function seed({
  tagId = TAG,
  tagRecipients = [{ tagId: TAG, recipients: [ACME] }],
  tagFolders = [{ tagId: TAG, folder: 'Clients/Acme', driveId: 'd-acme', driveName: 'Acme' }],
  allowSmtpExternal = true,
  meetings,
  // Un compte relié fait partir le mail par Gmail : les tests du mail passent
  // par le relais SMTP, ceux du dépôt ont besoin du compte.
  connected = false,
} = {}) {
  return {
    user: [userDoc(USER)],
    userActionSettings: [
      {
        email: USER,
        emailLower: USER,
        mail: { recipients: [DEFAUT], tagRecipients },
        storage: { folder: 'CR', tagFolders },
      },
    ],
    resume: meetings || [{ email: USER, emailLower: USER, meetingId: MEETING, tagId }],
    userTags: [{ email: USER, emailLower: USER, id: TAG, label: 'Acme' }],
    appSettings: [
      { key: 'auth', google: { enabled: true, clientId: 'id', clientSecret: 'secret' } },
      {
        key: 'actions',
        mail: { allowSmtpExternal },
        connections: { provider: 'google' },
        storage: { provider: '', folder: 'CR' },
      },
    ],
    userConnections: connected
      ? [
          {
            emailLower: USER,
            provider: 'google',
            account: 'perso@gmail.com',
            refreshToken: 'rt-123',
            scopes: [DRIVE_SCOPE],
          },
        ]
      : [],
  };
}

const meetingOf = (db, meetingId = MEETING) =>
  db.data.get('resume').find((doc) => doc.meetingId === meetingId);

function sendMail(app, document) {
  return app.inject({
    method: 'POST',
    url: '/api/actions/email',
    headers: { ...identityHeaders(USER), 'content-type': 'application/json' },
    body: JSON.stringify(document),
  });
}

function multipartBody(fields) {
  const boundary = '----mybriefdelivery';
  const chunks = Object.entries(fields).map(
    ([name, value]) =>
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
  );
  chunks.push(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="cr.pdf"\r\n` +
      `Content-Type: application/pdf\r\n\r\n%PDF faux\r\n`,
  );
  chunks.push(`--${boundary}--\r\n`);
  return { body: Buffer.from(chunks.join(''), 'utf8'), boundary };
}

function store(app, document) {
  const { body, boundary } = multipartBody(document);
  return app.inject({
    method: 'POST',
    url: '/api/actions/store',
    headers: {
      ...identityHeaders(USER),
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: body,
  });
}

describe('témoin du mail', () => {
  it('pose delivery.email sur la réunion, avec le tag dont la liste a servi', async () => {
    const { app, db } = buildTestApp({ seed: seed() });

    const res = await sendMail(app, { ...SUMMARY, meetingId: MEETING });

    expect(res.statusCode).toBe(200);
    const recorded = meetingOf(db).delivery.email;
    expect(recorded).toMatchObject({ to: [ACME], via: 'smtp', tagId: TAG, degraded: false });
    expect(recorded.at).toBeInstanceOf(Date);
    // La réponse rend le même témoin : la ligne s'allume sans recharger la liste.
    expect(res.json().delivery).toMatchObject({ to: [ACME], tagId: TAG, degraded: false });
    expect(typeof res.json().delivery.at).toBe('string');
  });

  it('vos destinataires habituels : pas de tag sur le témoin', async () => {
    const { app, db } = buildTestApp({ seed: seed({ tagRecipients: [] }) });

    await sendMail(app, { ...SUMMARY, meetingId: MEETING });

    expect(meetingOf(db).delivery.email).toMatchObject({ to: [DEFAUT], tagId: null });
  });

  it('un envoi amputé de ses destinataires tiers n’est pas parti « par le tag »', async () => {
    const { app, db } = buildTestApp({ seed: seed({ allowSmtpExternal: false }) });

    await sendMail(app, { ...SUMMARY, meetingId: MEETING });

    expect(meetingOf(db).delivery.email).toMatchObject({
      to: [USER],
      tagId: null,
      degraded: true,
    });
  });

  it('un renvoi remplace le témoin précédent', async () => {
    const before = new Date('2026-01-01T10:00:00Z');
    const { app, db } = buildTestApp({
      seed: seed({
        meetings: [
          {
            email: USER,
            emailLower: USER,
            meetingId: MEETING,
            tagId: TAG,
            delivery: { email: { at: before, to: ['ancien@x.fr'], tagId: null } },
          },
        ],
      }),
    });

    await sendMail(app, { ...SUMMARY, meetingId: MEETING });

    const recorded = meetingOf(db).delivery.email;
    expect(recorded.to).toEqual([ACME]);
    expect(recorded.at.getTime()).toBeGreaterThan(before.getTime());
  });

  it('une transcription n’allume rien', async () => {
    const { app, db } = buildTestApp({ seed: seed() });

    const res = await sendMail(app, { ...SUMMARY, kind: 'transcription', meetingId: MEETING });

    expect(res.statusCode).toBe(200);
    expect(meetingOf(db).delivery).toBeUndefined();
    expect(res.json().delivery).toBeUndefined();
  });

  it('sans meetingId, rien à allumer', async () => {
    const { app, db } = buildTestApp({ seed: seed() });

    const res = await sendMail(app, SUMMARY);

    expect(res.statusCode).toBe(200);
    expect(meetingOf(db).delivery).toBeUndefined();
    expect(res.json().delivery).toBeUndefined();
  });

  it('la réunion de quelqu’un d’autre n’est jamais marquée', async () => {
    const OTHER = 'autre@client.fr';
    const { app, db } = buildTestApp({
      seed: seed({
        meetings: [{ email: OTHER, emailLower: OTHER, meetingId: 'm-9', tagId: TAG }],
      }),
    });

    const res = await sendMail(app, { ...SUMMARY, meetingId: 'm-9' });

    expect(res.statusCode).toBe(200);
    expect(meetingOf(db, 'm-9').delivery).toBeUndefined();
    expect(res.json().delivery).toBeUndefined();
  });
});

describe('témoin du dépôt', () => {
  it('pose delivery.storage avec le dossier réellement utilisé et le tag', async () => {
    const { app, db } = buildTestApp({ seed: seed({ connected: true }) });

    const res = await store(app, { ...SUMMARY, meetingId: MEETING });

    expect(res.statusCode).toBe(200);
    const recorded = meetingOf(db).delivery.storage;
    expect(recorded).toMatchObject({
      provider: 'google',
      folder: 'Clients/Acme',
      driveName: 'Acme',
      tagId: TAG,
    });
    expect(recorded.at).toBeInstanceOf(Date);
    expect(res.json().delivery).toMatchObject({ folder: 'Clients/Acme', tagId: TAG });
  });

  it('le dossier habituel : pas de tag sur le témoin', async () => {
    const { app, db } = buildTestApp({ seed: seed({ connected: true, tagFolders: [] }) });

    await store(app, { ...SUMMARY, meetingId: MEETING });

    expect(meetingOf(db).delivery.storage).toMatchObject({ folder: 'CR', tagId: null });
  });

  it('un dépôt qui échoue n’allume rien', async () => {
    const { app, db } = buildTestApp({
      seed: seed({ connected: true }),
      driveStore: createFakeDriveStore({ fail: new Error('google_drive_upload_failed_500') }),
    });

    const res = await store(app, { ...SUMMARY, meetingId: MEETING });

    expect(res.statusCode).toBe(502);
    expect(meetingOf(db).delivery).toBeUndefined();
  });

  it('mail puis dépôt : les deux témoins coexistent', async () => {
    const { app, db } = buildTestApp({ seed: seed({ connected: true }) });

    await sendMail(app, { ...SUMMARY, meetingId: MEETING });
    await store(app, { ...SUMMARY, meetingId: MEETING });

    const { delivery } = meetingOf(db);
    expect(delivery.email.tagId).toBe(TAG);
    expect(delivery.storage.tagId).toBe(TAG);
  });
});
