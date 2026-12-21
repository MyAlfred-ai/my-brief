/**
 * Catalogue de la recherche dans les réglages — ce qu'elle propose à qui, et
 * qu'on y trouve ce qu'on cherche, en français comme en anglais.
 *
 * Une entrée qui mène à une page absente de la colonne ramènerait sur la page
 * d'accueil du panneau ; une carte absente ne s'allumerait pas. D'où les
 * tests de visibilité : rien n'est proposé qu'on ne puisse ouvrir.
 */
import { describe, it, expect } from 'vitest';
import { SETTING_ENTRIES, buildSettingsIndex } from './settingsSearch.js';
import { ADMIN_SECTIONS } from './adminSections.js';
import { CONFIG_SECTIONS, visibleConfigSections } from './configSections.js';
import { uiTextData } from './uiText.js';
import { prepareSearchIndex, searchSettings } from '../utils/settingsSearch.js';

/** La colonne de « Réglages » : c'est elle qui dit quels écrans existent. */
const column = (rights = {}) =>
  visibleConfigSections({
    connectable: true,
    feedbackUrl: 'https://f.test/',
    aiHelp: true,
    myBrain: true,
    mcp: true,
    browser: true,
    ...rights,
  });

const FULL = {
  configSections: column(),
  admin: true,
  password: true,
  systemAudio: true,
};

const search = (lang, query, ctx = FULL, owner = 'config') =>
  searchSettings(prepareSearchIndex(buildSettingsIndex(uiTextData[lang], ctx)), query, {
    boost: (entry) => (entry.panel === owner ? 0.5 : 0),
  });
const first = (lang, query, ctx, owner) => search(lang, query, ctx, owner)[0];

describe('catalogue — complet dans les deux langues', () => {
  it('chaque réglage a son titre en français ET en anglais', () => {
    for (const lang of ['fr', 'en']) {
      for (const entry of SETTING_ENTRIES) {
        expect(entry.title(uiTextData[lang]), `${lang} : ${entry.key}`).toBeTruthy();
        for (const term of entry.terms?.(uiTextData[lang]) || []) {
          expect(term, `${lang} : ${entry.key}`).toBeTruthy();
        }
      }
    }
  });

  it('chaque réglage vise une page qui existe', () => {
    const configIds = new Set(CONFIG_SECTIONS.map((s) => s.id));
    const adminIds = new Set(ADMIN_SECTIONS.map((s) => s.id));
    for (const entry of SETTING_ENTRIES) {
      const ids = entry.panel === 'config' ? configIds : adminIds;
      expect(ids.has(entry.section), entry.key).toBe(true);
      // Plus d'onglet dans « Réglages » : une entrée = un écran.
      if (entry.panel === 'config') expect(entry.sub, entry.key).toBeUndefined();
    }
  });

  it('les clés sont uniques', () => {
    const keys = buildSettingsIndex(uiTextData.fr, FULL).map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('les synonymes existent dans les deux langues, et chacun sert une entrée', () => {
    const fr = Object.keys(uiTextData.fr.settingsSearch.keywords).sort();
    const en = Object.keys(uiTextData.en.settingsSearch.keywords).sort();
    expect(en).toEqual(fr);
    // Une carte fondue dans sa page garde sa clé au catalogue.
    const keys = new Set([
      ...buildSettingsIndex(uiTextData.fr, FULL).map((e) => e.key),
      ...SETTING_ENTRIES.map((e) => e.key),
    ]);
    for (const key of fr) expect(keys.has(key), key).toBe(true);
  });

  it('une carte qui porte le nom de sa page ne fait pas une seconde ligne', () => {
    const storage = buildSettingsIndex(uiTextData.fr, FULL).filter(
      (e) => e.section === 'action-storage' && e.title === 'Entreposer',
    );
    expect(storage).toHaveLength(1);
    // …mais la page reprend la carte : son titre à allumer, ses libellés.
    expect(storage[0].reveal).toBe('Entreposer');
    expect(storage[0].terms).toContain('Dossier de dépôt');
  });
});

describe('catalogue — rien qu’on ne puisse ouvrir', () => {
  const index = (ctx) => buildSettingsIndex(uiTextData.fr, { ...FULL, ...ctx });

  it('un compte non administrateur ne voit aucune page d’administration', () => {
    expect(index({ admin: false }).some((e) => e.panel === 'admin')).toBe(false);
  });

  it('un administrateur trouve aussi l’administration depuis « Réglages »', () => {
    expect(first('fr', 'logo')).toMatchObject({ panel: 'admin', section: 'branding' });
  });

  it('« Comptes connectés » n’est proposé que s’il est dans la colonne', () => {
    const shown = visibleConfigSections({ connectable: false });
    expect(index({ configSections: shown }).some((e) => e.section === 'mail')).toBe(false);
    expect(index({}).some((e) => e.section === 'mail')).toBe(true);
  });

  it('« MyBrain » et ses cartes suivent le branchement de myBrain', () => {
    const mine = (e) => e.panel === 'config' && e.section === 'action-mybrain';
    expect(index({ configSections: column({ myBrain: false }) }).some(mine)).toBe(false);
    expect(index({}).filter(mine)).toHaveLength(3);
  });

  it('« Accès MCP » et ses cartes suivent l’ouverture du serveur MCP', () => {
    const mine = (e) => e.panel === 'config' && e.section === 'mcp';
    expect(index({ configSections: column({ mcp: false }) }).some(mine)).toBe(false);
    expect(index({}).filter(mine)).toHaveLength(3);
    expect(first('fr', 'jeton mcp')).toMatchObject({ section: 'mcp' });
    expect(first('en', 'mcp token', FULL, 'admin')).toMatchObject({
      panel: 'admin',
      section: 'mcp',
    });
  });

  it('« Aide IA » et ses cartes suivent le droit du groupe', () => {
    const mine = (e) => e.panel === 'config' && e.section === 'aiHelp';
    expect(index({ configSections: column({ aiHelp: false }) }).some(mine)).toBe(false);
    expect(index({}).some(mine)).toBe(true);
  });

  it('« Aide IA » se trouve à UN endroit : sa page, puis ses trois cartes', () => {
    const found = index({}).filter((e) => e.panel === 'config' && e.section === 'aiHelp');
    const pages = found.filter((e) => e.title === 'Aide IA');
    expect(pages).toHaveLength(1);
    expect(pages[0].path).toEqual(['Pendant la réunion']);
    expect(found.filter((e) => e.title !== 'Aide IA')).toHaveLength(3);
  });

  it('« Extension Chrome » n’existe que dans un navigateur d’ordinateur', () => {
    const has = (ctx) => index(ctx).some((e) => e.section === 'extension');
    expect(has({ configSections: column({ browser: false }) })).toBe(false);
    expect(has({})).toBe(true);
    // « Importer un audio », lui, reste : l'app mobile importe aussi.
    expect(
      index({ configSections: column({ browser: false }) }).some((e) => e.section === 'import'),
    ).toBe(true);
  });

  it('la carte « Mot de passe » n’existe que pour un compte à mot de passe', () => {
    const has = (ctx) => index(ctx).some((e) => e.key === 'config.profile.password');
    expect(has({ password: false })).toBe(false);
    expect(has({ password: true })).toBe(true);
  });

  it('« Son de l’ordinateur » n’existe que là où la carte s’affiche', () => {
    const has = (ctx) => index(ctx).some((e) => e.key === 'config.audio.system');
    expect(has({ systemAudio: false })).toBe(false);
    expect(has({ systemAudio: true })).toBe(true);
  });

  it('« Se déconnecter » n’est pas un réglage ; « Aide » est un lien', () => {
    const all = index({ configSections: visibleConfigSections({ signedIn: true }) });
    expect(all.some((e) => e.section === 'logout')).toBe(false);
    expect(all.find((e) => e.key === 'config.help').href).toMatch(/^https:/);
  });
});

describe('on trouve ce qu’on cherche', () => {
  const cases = {
    fr: [
      ['micro', 'config', 'audio'],
      ['changer la langue', 'config', 'profile'],
      ['mot de passe', 'config', 'profile'],
      ['dossier de dépôt', 'config', 'action-storage'],
      ['détection', 'config', 'detection'],
      ['mon contexte', 'config', 'context'],
      ['mots remplacés', 'config', 'corrections'],
      ['quota', 'config', 'usage'],
      ['extension chrome', 'config', 'extension'],
      ['importer un audio', 'config', 'import'],
      ['lire à voix haute', 'config', 'aiHelp'],
      ['slogan', 'admin', 'branding'],
      ['couleur', 'admin', 'branding'],
      ['clef openai', 'admin', 'ai'],
      ['sso', 'admin', 'auth'],
      ['vocabulaire', 'admin', 'company'],
      ['smtp', 'admin', 'actions'],
    ],
    en: [
      ['microphone', 'config', 'audio'],
      ['change language', 'config', 'profile'],
      ['password', 'config', 'profile'],
      ['folder', 'config', 'action-storage'],
      ['logo', 'admin', 'branding'],
      ['api key', 'admin', 'ai'],
      ['sso', 'admin', 'auth'],
    ],
  };
  for (const [lang, list] of Object.entries(cases)) {
    for (const [query, panel, section] of list) {
      it(`[${lang}] « ${query} » → ${panel} › ${section}`, () => {
        expect(first(lang, query)).toMatchObject({ panel, section });
      });
    }
  }

  it('un réglage ouvre sa page, et dit où elle est', () => {
    const hit = first('fr', 'mots déclencheurs');
    expect(hit).toMatchObject({ section: 'detection', sub: '' });
    expect(hit.path).toEqual(['Pendant la réunion', "Détection d'actions"]);
    expect(hit.reveal).toBe("Ce que l'assistant cherche");
  });

  it('un réglage replié sous « Réglages avancés » se trouve comme les autres', () => {
    expect(first('fr', 'banc d’essai')).toMatchObject({ section: 'detection' });
    expect(first('fr', 'profondeur')).toMatchObject({ section: 'detection', reveal: 'Rythme' });
  });

  it('« sonnette » mène à l’Aide IA', () => {
    expect(first('fr', 'sonnette')).toMatchObject({ panel: 'config', section: 'aiHelp' });
    expect(first('fr', 'aide ia')).toMatchObject({ panel: 'config', section: 'aiHelp' });
  });

  it('les trois contextes se trouvent sous « Mon contexte »', () => {
    expect(first('fr', 'mon organisation')).toMatchObject({ panel: 'config', section: 'context' });
    expect(first('fr', 'contexte du tag')).toMatchObject({ panel: 'config', section: 'context' });
  });

  it('un ancien nom de page retrouve la page renommée', () => {
    // « audio » est aussi dans le titre « Importer un audio », qui passe devant :
    // l'ancien nom de « Micro et son » le ramène quand même.
    expect(search('fr', 'audio').some((e) => e.section === 'audio')).toBe(true);
  });

  it('à égalité, le panneau ouvert d’abord', () => {
    expect(first('fr', 'templates', FULL, 'config').panel).toBe('config');
    expect(first('fr', 'templates', FULL, 'admin').panel).toBe('admin');
  });
});
