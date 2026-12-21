/**
 * Catalogue de « Réglages » — la colonne, ses liens, son geste.
 *
 * « Aide » ouvre la documentation en ligne depuis que l'aide intégrée a été
 * retirée ; « Déclarer un bug ou une idée » reprend le formulaire qui vivait en
 * bas de cette aide. Perdre l'un ou l'autre ne casserait aucun écran : seul ce
 * test le verrait. De même pour l'ordre de la colonne, et pour les écrans qui
 * ont changé d'adresse : un raccourci écrit avant le déménagement retomberait
 * sur « Mon profil » sans un mot.
 */
import { describe, it, expect } from 'vitest';
import { CONFIG_SECTIONS, movedConfigTarget, visibleConfigSections } from './configSections.js';
import { DOCS_URL } from './constants.js';
import { uiTextData } from './uiText.js';

const byId = Object.fromEntries(CONFIG_SECTIONS.map((s) => [s.id, s]));
const ids = (list) => list.map((item) => item.id);

describe('configSections — entrées LIEN', () => {
  it('« Aide » ouvre la documentation en ligne', () => {
    expect(DOCS_URL).toBe('https://docs.myalfred.ai/my-brief/');
    expect(byId.help.href).toBe(DOCS_URL);
  });

  it('« Aide » suit la documentation de l’installation quand elle en a une', () => {
    const help = visibleConfigSections({ docsUrl: 'https://aide.example.test/' }).find(
      (s) => s.id === 'help',
    );
    expect(help.href).toBe('https://aide.example.test/');
    expect(visibleConfigSections({ docsUrl: '' }).find((s) => s.id === 'help').href).toBe(DOCS_URL);
  });

  it('« Déclarer un bug » ouvre le formulaire de l’installation', () => {
    const feedback = visibleConfigSections({ feedbackUrl: 'https://retours.example.test/f' }).find(
      (s) => s.id === 'feedback',
    );
    expect(feedback.href).toBe('https://retours.example.test/f');
  });

  it('« Déclarer un bug » disparaît quand l’installation n’a pas de formulaire', () => {
    expect(ids(visibleConfigSections())).not.toContain('feedback');
    expect(ids(visibleConfigSections({ feedbackUrl: '' }))).not.toContain('feedback');
  });

  it('les liens restent là sans compte à relier', () => {
    const shown = ids(
      visibleConfigSections({
        connectable: false,
        feedbackUrl: 'https://retours.example.test/f',
      }),
    );
    expect(shown).toEqual(expect.arrayContaining(['help', 'feedback']));
  });

  it('chaque entrée a son libellé en français ET en anglais', () => {
    for (const lang of ['fr', 'en']) {
      for (const section of CONFIG_SECTIONS) {
        expect(section.label(uiTextData[lang]), `${lang} : ${section.id}`).toBeTruthy();
      }
    }
  });
});

const EVERYTHING = {
  connectable: true,
  signedIn: true,
  feedbackUrl: 'https://retours.example.test/f',
  aiHelp: true,
  myBrain: true,
  mcp: true,
  browser: true,
};
const inGroup = (group, ctx = EVERYTHING) =>
  ids(visibleConfigSections(ctx).filter((s) => s.group === group));

describe('configSections — la colonne des réglages', () => {
  it('une entrée par écran, six intertitres, dans l’ordre où l’on s’en sert', () => {
    const groups = [];
    for (const section of visibleConfigSections(EVERYTHING)) {
      if (section.group && groups[groups.length - 1] !== section.group) groups.push(section.group);
    }
    expect(groups).toEqual([
      'groupAccount',
      'groupKnowledge',
      'meetingSection',
      'actionsSection',
      'groupLibrary',
      'groupDevice',
    ]);
  });

  it('« Mon compte » ouvre la colonne, « Mon profil » en tête', () => {
    expect(visibleConfigSections(EVERYTHING)[0].id).toBe('profile');
    expect(inGroup('groupAccount')).toEqual(['profile', 'mail', 'usage', 'mcp']);
  });

  it('« Accès MCP » seulement là où le serveur MCP est ouvert (ou un jeton reste)', () => {
    expect(inGroup('groupAccount', { ...EVERYTHING, mcp: false })).toEqual([
      'profile',
      'mail',
      'usage',
    ]);
  });

  it('« Ce que l’IA sait » : le contexte, puis les mots remplacés', () => {
    expect(inGroup('groupKnowledge')).toEqual(['context', 'corrections']);
  });

  it('« Pendant la réunion » : la détection — et « Aide IA » pour qui y a droit', () => {
    expect(inGroup('meetingSection')).toEqual(['detection', 'aiHelp']);
    expect(inGroup('meetingSection', { ...EVERYTHING, aiHelp: false })).toEqual(['detection']);
  });

  it('« Après la réunion » : une action = une entrée ; « MyBrain » seulement là où il est branché', () => {
    expect(inGroup('actionsSection')).toEqual(['action-mail', 'action-storage', 'action-mybrain']);
    expect(inGroup('actionsSection', { ...EVERYTHING, myBrain: false })).toEqual([
      'action-mail',
      'action-storage',
    ]);
  });

  it('« Cet appareil » : le micro — et l’extension dans un navigateur d’ordinateur seulement', () => {
    expect(inGroup('groupDevice')).toEqual(['audio', 'extension']);
    expect(inGroup('groupDevice', { ...EVERYTHING, browser: false })).toEqual(['audio']);
  });

  it('le micro ne côtoie plus les mots remplacés ni la détection : il est à part', () => {
    expect(byId.audio.group).toBe('groupDevice');
    expect(byId.corrections.group).not.toBe(byId.audio.group);
    expect(byId.detection.group).not.toBe(byId.audio.group);
  });

  it('« Aide IA » n’existe qu’à UN endroit', () => {
    expect(ids(CONFIG_SECTIONS).filter((id) => id === 'aiHelp')).toHaveLength(1);
  });

  it('« Entreposer » porte l’identifiant sous lequel le diagnostic range ses constats', () => {
    // services/api/lib/configChecks.js : `action-storage`, `tags`, `mail`.
    for (const id of ['action-storage', 'tags', 'mail']) expect(byId[id], id).toBeTruthy();
  });

  it('« Importer un audio » ouvre le pied de colonne : une section sans groupe, avant les liens', () => {
    const shown = ids(visibleConfigSections(EVERYTHING));
    expect(shown.slice(shown.indexOf('extension') + 1)).toEqual([
      'import',
      'help',
      'feedback',
      'logout',
    ]);
    expect(byId.import.group).toBeUndefined();
    expect(byId.import.href).toBeUndefined();
    expect(byId.import.action).toBeUndefined();
  });

  it('chaque intertitre a son libellé en français ET en anglais', () => {
    const groups = new Set(CONFIG_SECTIONS.map((s) => s.group).filter(Boolean));
    for (const lang of ['fr', 'en']) {
      for (const group of groups) {
        expect(uiTextData[lang].config[group], `${lang} : ${group}`).toBeTruthy();
      }
    }
  });

  it('« Comptes connectés » n’apparaît que s’il y a un compte à relier', () => {
    expect(ids(visibleConfigSections())).not.toContain('mail');
    expect(ids(visibleConfigSections({ connectable: true }))).toContain('mail');
  });

  it('« Se déconnecter » ferme la colonne : un geste, pour une session ouverte seulement', () => {
    const sections = visibleConfigSections({ signedIn: true });
    const last = sections[sections.length - 1];
    expect(last).toMatchObject({ id: 'logout', action: 'logout', danger: true });
    // Ni lien ni section : pas d'adresse, pas d'intertitre.
    expect(last.href).toBeUndefined();
    expect(last.group).toBeUndefined();
    expect(ids(visibleConfigSections())).not.toContain('logout');
  });
});

describe('configSections — écrans qui ont changé d’adresse', () => {
  // Les pages à onglets d'avant le 2026-12-15 : chaque onglet est une entrée.
  const moves = [
    ['ai', '', 'context'],
    ['ai', 'context', 'context'],
    ['ai', 'aiHelp', 'aiHelp'],
    ['ai', 'detection', 'detection'],
    ['ai', 'corrections', 'corrections'],
    ['meeting', '', 'audio'],
    ['meeting', 'audio', 'audio'],
    ['meeting', 'corrections', 'corrections'],
    ['meeting', 'detection', 'detection'],
    ['meeting', 'aiHelp', 'aiHelp'],
    ['actions', '', 'action-mail'],
    ['actions', 'mail', 'action-mail'],
    ['actions', 'storage', 'action-storage'],
    ['actions', 'mybrain', 'action-mybrain'],
    ['tools', '', 'import'],
  ];

  it('une ancienne adresse mène à la place d’aujourd’hui', () => {
    for (const [section, sub, to] of moves) {
      expect(movedConfigTarget(section, sub), `${section}/${sub}`).toEqual({
        section: to,
        sub: '',
      });
    }
  });

  it('chaque destination est une entrée de la colonne, et ne ricoche pas', () => {
    for (const [, , to] of moves) {
      expect(byId[to], to).toBeTruthy();
      expect(movedConfigTarget(to)).toBeNull();
    }
  });

  it('une adresse d’aujourd’hui reste où elle est', () => {
    for (const section of CONFIG_SECTIONS) expect(movedConfigTarget(section.id)).toBeNull();
  });
});
