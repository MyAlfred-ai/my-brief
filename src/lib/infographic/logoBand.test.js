/**
 * Bandeau des logos de l'infographie illustrée (logoBand.js).
 *
 * Ce que ces tests tiennent :
 *   - un logo n'est jamais déformé (proportions gardées), ni agrandi s'il est
 *     en pixels — un logo agrandi devient flou ;
 *   - chaque logo dit ce qu'il est : un sur-titre (« ENTREPRISE », « CLIENT
 *     OU PROJET »), et le nom du tag ;
 *   - la bande prend la couleur sombre du dessin, un gris neutre s'il n'en a
 *     pas — jamais une couleur écrite ici ;
 *   - sans logo, l'image passe telle quelle ; un logo illisible est omis, et
 *     une composition en échec rend l'image brute — l'infographie ne
 *     disparaît jamais.
 *
 * Le rendu réel (canvas, polices) se vérifie dans Chromium : ici, un faux
 * canvas qui note ce qu'on lui demande de peindre.
 */
import { describe, it, expect } from 'vitest';
import { get } from 'svelte/store';
import {
  bandColors,
  composeWithLogoBand,
  createLogoBandComposer,
  ellipsize,
  fitCaption,
  logoBandEntries,
  logoBandLayout,
  logoBandTextMax,
  wrapName,
} from './logoBand.js';

const TEXTS = { bandCompany: 'Entreprise', bandTag: 'Client ou projet' };
const PNG = 'data:image/png;base64,iVBORw0KGgo';
const SVG = 'data:image/svg+xml;base64,PHN2Zw==';

describe('logoBandEntries', () => {
  it('aucun logo : aucune entrée', () => {
    expect(
      logoBandEntries({ companyLogo: '', tagLogo: '', tagLabel: 'Atlas', texts: TEXTS }),
    ).toEqual([]);
  });

  it("l'entreprise d'abord, puis le tag, chacun avec ce qu'il est", () => {
    expect(
      logoBandEntries({ companyLogo: 'a', tagLogo: 'b', tagLabel: 'Atlas', texts: TEXTS }),
    ).toEqual([
      { src: 'a', label: 'Entreprise', name: '' },
      { src: 'b', label: 'Client ou projet', name: 'Atlas' },
    ]);
    expect(logoBandEntries({ tagLogo: 'b', tagLabel: 'Atlas', texts: TEXTS })).toEqual([
      { src: 'b', label: 'Client ou projet', name: 'Atlas' },
    ]);
  });
});

describe('logoBandLayout', () => {
  it('un logo : bande arrondie sous l’image, pastille centrée, logo réduit sans déformation', () => {
    const geo = logoBandLayout({ width: 1024, height: 1536, logos: [{ w: 512, h: 512 }] });
    expect(geo.width).toBe(1024);
    expect(geo.height).toBe(1536 + 176);
    expect(geo.area).toEqual({ y: 1536, h: 176 });
    expect(geo.band).toEqual({ x: 12, y: 1548, w: 1000, h: 152, r: 18 });
    expect(geo.separators).toEqual([]);
    const [slot] = geo.slots;
    // Sans texte mesuré : la pastille seule, au centre.
    expect(slot.pill).toEqual({ x: 407, y: 1574, w: 210, h: 100, r: 14 });
    // Logo carré : 74 de haut au plus, centré dans la pastille.
    expect(slot.logo).toEqual({ x: 475, y: 1587, w: 74, h: 74 });
  });

  it('avec sa légende : pastille et texte centrés ensemble, texte centré sur la pastille', () => {
    const geo = logoBandLayout({
      width: 1024,
      height: 1536,
      logos: [{ w: 512, h: 512, textW: 100, textH: 42 }],
    });
    const [slot] = geo.slots;
    // 210 + 22 + 100 = 332 de large, centré sur 1 000.
    expect(slot.pill.x).toBe(12 + (1000 - 332) / 2);
    expect(slot.text).toEqual({ x: slot.pill.x + 210 + 22, y: 1574 + 50 - 21 });
  });

  it('deux logos : une colonne chacun, un filet entre les deux, proportions gardées', () => {
    const geo = logoBandLayout({
      width: 1024,
      height: 1536,
      logos: [
        { w: 600, h: 150 },
        { w: 512, h: 512 },
      ],
    });
    expect(geo.separators).toEqual([{ x: 512 - 0.75, y: 1548 + 28, w: 1.5, h: 152 - 56 }]);
    const [company, tag] = geo.slots;
    // Logo en longueur : 178 de large au plus, 600 × 150 → 178 × 44,5.
    expect([company.logo.w, company.logo.h]).toEqual([178, 44.5]);
    expect(company.logo.w / company.logo.h).toBe(600 / 150);
    expect(company.pill.x).toBe(12 + (500 - 210) / 2);
    expect(company.logo.y).toBe(1574 + (100 - 44.5) / 2);
    expect([tag.logo.w, tag.logo.h]).toEqual([74, 74]);
    expect(tag.pill.x).toBe(512 + (500 - 210) / 2);
  });

  it('un petit logo en pixels n’est pas agrandi ; un SVG, si', () => {
    const [small] = logoBandLayout({ width: 1024, height: 1536, logos: [{ w: 60, h: 30 }] }).slots;
    expect([small.logo.w, small.logo.h]).toEqual([60, 30]);
    const [vector] = logoBandLayout({
      width: 1024,
      height: 1536,
      logos: [{ w: 50, h: 50, svg: true }],
    }).slots;
    expect([vector.logo.w, vector.logo.h]).toEqual([74, 74]);
  });

  it('SVG sans taille propre : toute la boîte (le SVG garde lui-même ses proportions)', () => {
    const [slot] = logoBandLayout({
      width: 1024,
      height: 1536,
      logos: [{ w: 0, h: 0, svg: true }],
    }).slots;
    expect([slot.logo.w, slot.logo.h]).toEqual([178, 74]);
  });

  it('une image plus large : le bandeau suit à l’échelle', () => {
    const geo = logoBandLayout({ width: 2048, height: 3072, logos: [{ w: 1024, h: 1024 }] });
    expect(geo.area).toEqual({ y: 3072, h: 352 });
    expect(geo.band.r).toBe(36);
    expect(geo.slots[0].logo.w).toBe(148);
  });
});

describe('logoBandTextMax', () => {
  it('la place du texte à droite de la pastille, selon le nombre de colonnes', () => {
    // Colonne de 500 : 500 − 2 × 28 − 210 − 22.
    expect(logoBandTextMax(1024, 2)).toBe(212);
    expect(logoBandTextMax(1024, 1)).toBe(712);
    expect(logoBandTextMax(2048, 2)).toBe(424);
  });
});

describe('wrapName', () => {
  const measure = (text, size) => text.length * size * 0.5; // 10 px par car. au corps 20
  it('pas de nom : aucune ligne ; un nom qui tient : une ligne', () => {
    expect(wrapName('', 200, 20, measure)).toEqual({ size: 20, lines: [] });
    expect(wrapName('Atlas', 200, 20, measure)).toEqual({ size: 20, lines: ['Atlas'] });
  });

  it('trop long pour une ligne : coupé entre deux mots, sur deux lignes', () => {
    expect(wrapName('Rénovation du siège Atlas', 200, 20, measure)).toEqual({
      size: 20,
      lines: ['Rénovation du siège', 'Atlas'],
    });
  });

  it('trop long pour deux lignes : la seconde finit par « … » et tient', () => {
    const fit = wrapName(
      'Rénovation complète du siège social de la société Atlas',
      200,
      20,
      measure,
    );
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines[0]).toBe('Rénovation complète');
    expect(fit.lines[1].endsWith('…')).toBe(true);
    expect(measure(fit.lines[1], 20)).toBeLessThanOrEqual(200);
  });

  it('un seul mot trop long : réduit, puis « … », sur une ligne', () => {
    const fit = wrapName('x'.repeat(40), 200, 20, measure);
    expect(fit.lines).toHaveLength(1);
    expect(fit.size).toBeCloseTo(20 * 0.72, 5);
    expect(measure(fit.lines[0], fit.size)).toBeLessThanOrEqual(200);
  });
});

/** Une image de synthèse : `paint(x, y)` donne [r, g, b] pour chaque pixel. */
function pixels(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  return { data, width, height };
}

describe('bandColors', () => {
  const NAVY = [16, 40, 75];
  const MIST = [232, 240, 252];

  it('la couleur sombre la plus présente du dessin, et celle de son bord bas', () => {
    // Un en-tête bleu nuit, un fond blanc, un bas bleu pâle ; un peu de texte noir.
    const img = pixels(100, 200, (x, y) => {
      if (y < 30) return NAVY;
      if (y >= 190) return MIST;
      if (y % 10 === 0) return [17, 17, 17];
      return [255, 255, 255];
    });
    const colors = bandColors(img);
    expect(colors.accent).toBe('rgb(16, 40, 75)');
    expect(colors.surround).toBe('rgb(232, 240, 252)');
  });

  it('pas de couleur sombre (texte noir et gris seulement) : un gris neutre', () => {
    const img = pixels(100, 100, (x, y) => (y % 4 === 0 ? [20, 20, 22] : [250, 250, 250]));
    expect(bandColors(img).accent).toBe('#27272a');
  });

  it('une teinte sombre à peine présente ne compte pas', () => {
    const img = pixels(100, 100, (x, y) => (x === 0 && y < 10 ? NAVY : [255, 255, 255]));
    expect(bandColors(img).accent).toBe('#27272a');
  });

  it('une couleur trop claire pour un texte blanc ne compte pas', () => {
    // Vert vif : sombre en apparence, mais un texte blanc y serait peu lisible.
    const img = pixels(100, 100, (x, y) => (y < 50 ? [0, 150, 0] : [255, 255, 255]));
    expect(bandColors(img).accent).toBe('#27272a');
  });
});

describe('ellipsize', () => {
  const measure = (text) => text.length * 10;
  it('un texte qui tient reste entier ; trop long, il finit par « … » et tient', () => {
    expect(ellipsize('Atlas', 100, measure)).toBe('Atlas');
    const cut = ellipsize('Client ou projet : Rénovation du siège', 120, measure);
    expect(cut.endsWith('…')).toBe(true);
    expect(measure(cut)).toBeLessThanOrEqual(120);
  });
});

describe('fitCaption', () => {
  // Largeur proportionnelle au corps : 0,5 × corps par caractère.
  const measure = (text, size) => text.length * size * 0.5;
  it('tient au corps plein : inchangée', () => {
    expect(fitCaption('Entreprise', 464, 22, measure)).toEqual({ text: 'Entreprise', size: 22 });
  });

  it('un peu trop longue : réduite juste ce qu’il faut, entière', () => {
    const text = 'Client ou projet : Rénovation du siège Atlas'; // 44 car. → 484 px à 22
    const fit = fitCaption(text, 464, 22, measure);
    expect(fit.text).toBe(text);
    expect(fit.size).toBeCloseTo((22 * 464) / 484, 5);
  });

  it('bien trop longue : 72 % au plus petit, puis « … »', () => {
    const fit = fitCaption('x'.repeat(80), 464, 22, measure);
    expect(fit.size).toBeCloseTo(22 * 0.72, 5);
    expect(fit.text.endsWith('…')).toBe(true);
    expect(measure(fit.text, fit.size)).toBeLessThanOrEqual(464);
  });
});

/** Faux canvas : note ce qu'on y peint. */
function fakeDeps({ broken = [], unreadable = false } = {}) {
  const calls = [];
  const ctx = {
    fillStyle: '',
    font: '',
    letterSpacing: '0px',
    drawImage: (img, x, y, w, h) => calls.push(['drawImage', img.src, x, y, w, h]),
    fillRect: (...args) => calls.push(['fillRect', ctx.fillStyle, ...args]),
    fillText: (text, x, y) => calls.push(['fillText', text, x, y]),
    // Une demi-chasse par caractère, au corps de la police courante.
    measureText: (text) => ({ width: text.length * parseFloat(ctx.font.split(' ')[1]) * 0.5 }),
    beginPath: () => {},
    moveTo: () => {},
    arcTo: () => {},
    closePath: () => {},
    fill: () => calls.push(['fill', ctx.fillStyle]),
    getImageData: (x, y, w, h) => {
      if (unreadable) throw new Error('SecurityError');
      // Dessin à en-tête bleu nuit, le reste blanc.
      return pixels(w, h, (px, py) => (py < h / 4 ? [16, 40, 75] : [255, 255, 255]));
    },
  };
  const sizes = { base: [64, 96], [PNG]: [512, 512], [SVG]: [0, 0] };
  return {
    calls,
    deps: {
      loadImage: async (src) => {
        if (broken.includes(src)) throw new Error('illisible');
        const [w, h] = sizes[src] || [100, 100];
        return { src, naturalWidth: w, naturalHeight: h };
      },
      createCanvas: (w, h) => ({
        width: w,
        height: h,
        getContext: () => ctx,
        toDataURL: () => `composed:${Math.round(w)}x${Math.round(h)}`,
      }),
      fontFamily: 'sans-serif',
    },
  };
}

describe('composeWithLogoBand', () => {
  const entries = [
    { src: SVG, label: 'Entreprise', name: '' },
    { src: PNG, label: 'Client ou projet', name: 'Atlas' },
  ];

  it('peint le dessin tel quel, puis la bande à sa couleur, chaque logo et sa légende', async () => {
    const { calls, deps } = fakeDeps();
    // Dessin de 64 × 96 : bandeau de 176 × 64 / 1 024 = 11.
    expect(await composeWithLogoBand('base', entries, deps)).toBe('composed:64x107');
    const draws = calls.filter((c) => c[0] === 'drawImage');
    expect(draws[0]).toEqual(['drawImage', 'base', 0, 0, 64, 96]);
    expect(draws.slice(1).map((c) => c[1])).toEqual([SVG, PNG]);
    // La bande prend le bleu nuit du dessin ; les pastilles sont blanches.
    const fills = calls.filter((c) => c[0] === 'fill').map((c) => c[1]);
    expect(fills).toEqual(['rgb(16, 40, 75)', '#ffffff', '#ffffff']);
    // Sur-titres en capitales, puis le nom du tag.
    expect(calls.filter((c) => c[0] === 'fillText').map((c) => c[1])).toEqual([
      'ENTREPRISE',
      'CLIENT OU PROJET',
      'Atlas',
    ]);
  });

  it('dessin illisible pour le canvas (pixels protégés) : la bande en gris neutre', async () => {
    const { calls, deps } = fakeDeps({ unreadable: true });
    await composeWithLogoBand('base', entries, deps);
    expect(calls.find((c) => c[0] === 'fill')[1]).toBe('#27272a');
  });

  it('sans logo : l’image d’origine, sans rien charger', async () => {
    const { calls, deps } = fakeDeps();
    expect(await composeWithLogoBand('base', [], deps)).toBe('base');
    expect(calls).toEqual([]);
  });

  it('un logo illisible est omis ; l’autre prend toute la bande', async () => {
    const { calls, deps } = fakeDeps({ broken: [SVG] });
    await composeWithLogoBand('base', entries, deps);
    const draws = calls.filter((c) => c[0] === 'drawImage');
    expect(draws.map((c) => c[1])).toEqual(['base', PNG]);
    expect(calls.filter((c) => c[0] === 'fill')).toHaveLength(2);
  });

  it('tous les logos illisibles : l’image d’origine', async () => {
    const { deps } = fakeDeps({ broken: [SVG, PNG] });
    expect(await composeWithLogoBand('base', entries, deps)).toBe('base');
  });

  it('le dessin illisible : la promesse échoue (l’appelant garde l’image brute)', async () => {
    const { deps } = fakeDeps({ broken: ['base'] });
    await expect(composeWithLogoBand('base', entries, deps)).rejects.toThrow();
  });
});

describe('createLogoBandComposer', () => {
  const ENTRY = [{ src: PNG, label: 'Entreprise', name: '' }];

  it('l’image brute d’abord, puis la composée', async () => {
    let release;
    const composer = createLogoBandComposer(
      (base) => new Promise((resolve) => (release = () => resolve(`${base}+band`))),
    );
    const done = composer.update('raw', ENTRY);
    expect(get(composer)).toBe('raw');
    release();
    await done;
    expect(get(composer)).toBe('raw+band');
  });

  it('composition en échec : l’image brute reste', async () => {
    const composer = createLogoBandComposer(() => Promise.reject(new Error('canvas')));
    await composer.update('raw', ENTRY);
    expect(get(composer)).toBe('raw');
  });

  it('une composition périmée ne remplace pas la suivante', async () => {
    const pending = [];
    const composer = createLogoBandComposer(
      (base) => new Promise((resolve) => pending.push(() => resolve(`${base}+band`))),
    );
    const first = composer.update('a', ENTRY);
    const second = composer.update('b', ENTRY);
    pending[1]();
    await second;
    pending[0]();
    await first;
    expect(get(composer)).toBe('b+band');
  });

  it('mêmes entrées : pas de seconde composition ; même dessin, nouveaux logos : la composée reste affichée en attendant', async () => {
    let count = 0;
    const releases = [];
    const composer = createLogoBandComposer(
      (base, entries) =>
        new Promise((resolve) => {
          count += 1;
          releases.push(() => resolve(`${base}+${entries.length}`));
        }),
    );
    const first = composer.update('raw', ENTRY);
    releases[0]();
    await first;
    await composer.update('raw', [...ENTRY]);
    expect(count).toBe(1);
    const next = composer.update('raw', [
      ...ENTRY,
      { src: SVG, label: 'Client ou projet', name: 'Atlas' },
    ]);
    expect(get(composer)).toBe('raw+1');
    releases[1]();
    await next;
    expect(get(composer)).toBe('raw+2');
  });

  it('plus de logo, ou plus d’image : l’image brute, sans composer', async () => {
    let count = 0;
    const composer = createLogoBandComposer(async () => {
      count += 1;
      return 'x';
    });
    await composer.update('raw', []);
    expect(get(composer)).toBe('raw');
    await composer.update('', ENTRY);
    expect(get(composer)).toBe('');
    expect(count).toBe(0);
  });
});
