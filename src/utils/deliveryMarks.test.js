import { describe, it, expect } from 'vitest';
import { uiTextData } from '../config/uiText.js';
import { deliveryMarks } from './deliveryMarks.js';

const texts = uiTextData.fr.sidebar.delivery;
const TAG = { id: 'tag-acme', label: 'Acme', color: 'teal' };
const tagsById = new Map([[TAG.id, TAG]]);
// 14:32 heure locale, quel que soit le fuseau de la machine de test.
const AT = new Date(2026, 10, 27, 14, 32).toISOString();

const marks = (delivery, extra = {}) =>
  deliveryMarks(delivery, { tagsById, texts, lang: 'fr', ...extra });

describe('deliveryMarks', () => {
  it('rien d’envoyé : aucune marque', () => {
    expect(marks(undefined)).toEqual([]);
    expect(marks(null)).toEqual([]);
    expect(marks({})).toEqual([]);
  });

  it('le mail d’abord, le dépôt ensuite', () => {
    const list = marks({
      storage: { at: AT, folder: 'CR', tagId: null },
      email: { at: AT, to: ['a@x.fr'], tagId: null },
    });
    expect(list.map((m) => m.channel)).toEqual(['email', 'storage']);
  });

  it('mail par la liste du tag : le tag, la date et les destinataires', () => {
    const [mark] = marks({
      email: { at: AT, to: ['dg@acme.com', 'daf@acme.com', 'rh@acme.com'], tagId: TAG.id },
    });
    expect(mark.tag).toBe(TAG);
    expect(mark.label).toBe('Résumé envoyé par mail');
    expect(mark.title).toBe('Envoyé par mail le 27/11 à 14:32');
    expect(mark.detail).toBe('À dg@acme.com, daf@acme.com +1, destinataires du tag Acme');
  });

  it('vos destinataires habituels : pas de tag, gris', () => {
    const [mark] = marks({ email: { at: AT, to: ['equipe@client.fr'], tagId: null } });
    expect(mark.tag).toBe(null);
    expect(mark.detail).toBe('À vos destinataires habituels : equipe@client.fr');
  });

  it('un envoi dégradé le dit, sans tag', () => {
    const [mark] = marks({
      email: { at: AT, to: ['moi@client.fr'], tagId: null, degraded: true },
    });
    expect(mark.tag).toBe(null);
    expect(mark.detail).toBe('À vous seul : les adresses extérieures ont été retirées');
  });

  it('un tag supprimé depuis : gris, sans le nommer', () => {
    const [mark] = marks({ email: { at: AT, to: ['dg@acme.com'], tagId: 'disparu' } });
    expect(mark.tag).toBe(null);
    expect(mark.detail).toBe('À dg@acme.com');
  });

  it('dépôt dans le dossier du tag : chemin lisible et bibliothèque', () => {
    const [mark] = marks({
      storage: { at: AT, folder: 'Clients/Acme', driveName: 'Projets', tagId: TAG.id },
    });
    expect(mark.tag).toBe(TAG);
    expect(mark.label).toBe('Résumé déposé');
    expect(mark.title).toBe('Déposé le 27/11 à 14:32');
    expect(mark.detail).toBe('Dans Clients › Acme (Projets), le dossier du tag Acme');
  });

  it('dépôt habituel sans chemin connu : le dossier par défaut', () => {
    const [mark] = marks({ storage: { at: AT, folder: '', driveName: '', tagId: null } });
    expect(mark.detail).toBe('Dans le dossier par défaut');
  });

  it('une date illisible ne casse pas la ligne', () => {
    const [mark] = marks({ email: { at: 'n/a', to: ['a@x.fr'], tagId: null } });
    expect(mark.title).toBe('Résumé envoyé par mail');
  });

  it('en anglais', () => {
    const [mark] = deliveryMarks(
      { storage: { at: AT, folder: 'CR', tagId: TAG.id } },
      { tagsById, texts: uiTextData.en.sidebar.delivery, lang: 'en' },
    );
    expect(mark.title).toBe('Stored on 27/11 at 14:32');
    expect(mark.detail).toBe('In CR, the Acme tag folder');
  });
});
