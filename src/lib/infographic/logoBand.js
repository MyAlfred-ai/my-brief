/**
 * Bandeau des LOGOS de l'infographie illustrée — le logo de l'entreprise
 * (Marque & apparence) et celui du tag de la réunion, ajoutés TELS QUELS sous
 * l'image que le modèle a dessinée, chacun avec ce qu'il est (demande du
 * 2026-12-16).
 *
 * ── Pourquoi collés, et pas dessinés ────────────────────────────────────────
 * Un modèle d'image ne recopie jamais un logo : même reçu en référence, il le
 * redessine et en déforme les lettres. Seul un collage garde les vrais
 * pixels. Le modèle est seulement prévenu qu'ils viendront, pour qu'il n'en
 * invente pas un faux (services/api/lib/infographicIllustrated.js).
 *
 * ── Pourquoi ici, dans le navigateur ────────────────────────────────────────
 * Comme pour l'infographie en gabarit : les logos sont lus au moment de
 * l'affichage — un logo changé s'applique aux images existantes, sans les
 * redessiner (sans les repayer) — et l'API n'a pas de bibliothèque d'image.
 * L'image enregistrée reste celle du modèle ; la vignette, la visionneuse et
 * le PNG téléchargé montrent la composée.
 *
 * ── Son allure : la variante « Accent » (choisie le 2026-12-16) ──────────────
 * Une bande arrondie de la couleur SOMBRE la plus présente du dessin — le
 * bleu nuit d'un en-tête, le plus souvent —, chaque logo sur une pastille
 * blanche, son sur-titre (« ENTREPRISE », « CLIENT OU PROJET ») et le nom du
 * tag à droite, en blanc. Le premier bandeau, blanc et légendé d'une ligne,
 * faisait « ajouté » ; celui-ci passe pour le pied de l'infographie.
 * Écartées : un pied de document sobre, des cartes sur fond teinté (maquettes
 * comparées sur une vraie infographie). La couleur est LUE dans le dessin,
 * jamais écrite ici (pas de couleur de marque en dur) : sans teinte sombre
 * nette, un gris neutre. Le blanc des textes y reste lisible — la couleur
 * retenue est assez sombre pour ça. Les pastilles blanches gardent lisible
 * tout logo pensé pour un fond clair, fond transparent compris.
 *
 * ── Règles ──────────────────────────────────────────────────────────────────
 *   - le dessin n'est ni recouvert ni recadré : le bandeau s'AJOUTE dessous ;
 *   - un logo n'est jamais déformé (« contain »), ni agrandi s'il est en
 *     pixels (il deviendrait flou) ; un SVG sans taille propre en reçoit une,
 *     tirée de son `viewBox` (svg.js) ;
 *   - un logo illisible est omis ; un dessin illisible fait échouer la
 *     composition, et l'appelant garde l'image brute — l'infographie ne
 *     disparaît jamais.
 *
 * Mesures en pixels d'une image de 1 024 de large (le format du modèle), mises
 * à l'échelle de la largeur réelle.
 */
import { writable } from 'svelte/store';
import { isSvgDataUrl, svgHasOwnSize, svgRatio, svgWithSize } from './svg.js';

const REF_WIDTH = 1024;
const AREA_H = 176; // hauteur ajoutée sous le dessin
const OUTER = 12; // marge de la bande arrondie dans cette hauteur
const BAND_R = 18;
const COL_PAD = 28; // marge du groupe pastille + texte dans sa colonne
const SEP_INSET = 28; // le filet entre deux colonnes s'arrête avant les bords
const SEP_W = 1.5;
const PILL_W = 210;
const PILL_H = 100;
const PILL_R = 14;
const LOGO_PAD_X = 16; // marge du logo dans sa pastille
const LOGO_PAD_Y = 13;
const TEXT_GAP = 22; // entre la pastille et le texte
const LABEL_SIZE = 12; // sur-titre, en capitales espacées
const LABEL_TRACK = 2;
const NAME_SIZE = 17; // nom du tag
const NAME_LINE = 21;
const LABEL_GAP = 9; // entre le sur-titre et le nom
const CAPTION_MIN_SCALE = 0.72; // un texte long se réduit jusque-là avant « … »

// Seuls littéraux de couleur : des neutres. La bande prend celle du dessin.
const FALLBACK_ACCENT = '#27272a';
const FALLBACK_SURROUND = '#ffffff';
const PILL_COLOR = '#ffffff';
const LABEL_COLOR = 'rgba(255, 255, 255, 0.7)';
const NAME_COLOR = '#ffffff';
const SEP_COLOR = 'rgba(255, 255, 255, 0.2)';

/**
 * La couleur de la bande se choisit parmi les teintes assez SOMBRES pour un
 * texte blanc (luminance relative < 0,12 : contraste ≥ 6:1) et assez
 * COLORÉES pour ne pas être le noir du texte (écart entre canaux ≥ 40) ; la
 * plus présente l'emporte si elle couvre au moins 1 % du dessin — en deçà,
 * c'est un détail du dessin, pas sa couleur.
 */
const ACCENT_MAX_LUMINANCE = 0.12;
const ACCENT_MIN_CHROMA = 40;
const ACCENT_MIN_SHARE = 0.01;
const SAMPLE_STEP = 4; // un pixel sur quatre suffit
const SURROUND_ROWS = 4; // le bord bas du dessin, d'où part le bandeau

/**
 * Les logos à poser, dans l'ordre : l'entreprise, puis le tag.
 *
 * @param {object} params
 * @param {string} [params.companyLogo] - data URL, '' si non renseigné
 * @param {string} [params.tagLogo] - data URL, '' sans tag ou sans logo
 * @param {string} [params.tagLabel]
 * @param {{bandCompany: string, bandTag: string}} params.texts - uiText `infographic.illustrated`
 * @returns {Array<{src: string, label: string, name: string}>}
 */
export function logoBandEntries({ companyLogo = '', tagLogo = '', tagLabel = '', texts }) {
  const entries = [];
  if (companyLogo) entries.push({ src: companyLogo, label: texts.bandCompany, name: '' });
  if (tagLogo) entries.push({ src: tagLogo, label: texts.bandTag, name: tagLabel });
  return entries;
}

/**
 * Taille d'un logo dans sa boîte, proportions gardées. `w`/`h` nuls (SVG sans
 * taille ni `viewBox` lisible) : toute la boîte — le SVG y garde lui-même ses
 * proportions (`preserveAspectRatio`).
 */
function fitLogo({ w, h, svg }, boxW, boxH) {
  if (!(w > 0 && h > 0)) return { w: boxW, h: boxH };
  const fitted =
    boxW / w <= boxH / h ? { w: boxW, h: (h * boxW) / w } : { w: (w * boxH) / h, h: boxH };
  return !svg && fitted.w > w ? { w, h } : fitted;
}

/**
 * Largeur laissée au texte, à droite de la pastille, dans une colonne.
 *
 * @param {number} width - largeur du dessin
 * @param {number} count - nombre de logos (de colonnes)
 * @returns {number}
 */
export function logoBandTextMax(width, count) {
  const u = width / REF_WIDTH;
  const colW = (REF_WIDTH - 2 * OUTER) / Math.max(1, count);
  return (colW - 2 * COL_PAD - PILL_W - TEXT_GAP) * u;
}

/**
 * Géométrie de l'image composée : le dessin en haut, la bande dessous, une
 * colonne par logo — la pastille et son texte centrés ensemble dans la
 * colonne, le texte centré en hauteur sur la pastille.
 *
 * @param {object} params
 * @param {number} params.width - largeur du dessin
 * @param {number} params.height - hauteur du dessin
 * @param {Array<{w: number, h: number, svg?: boolean, textW?: number, textH?: number}>} params.logos -
 *   tailles propres, et celle du texte une fois mesuré (0 avant)
 * @returns {{width: number, height: number, area: {y: number, h: number},
 *   band: {x: number, y: number, w: number, h: number, r: number},
 *   separators: Array<{x: number, y: number, w: number, h: number}>,
 *   slots: Array<{pill: {x: number, y: number, w: number, h: number, r: number},
 *     logo: {x: number, y: number, w: number, h: number}, text: {x: number, y: number}}>}}
 */
export function logoBandLayout({ width, height, logos }) {
  const u = width / REF_WIDTH;
  const band = {
    x: OUTER * u,
    y: height + OUTER * u,
    w: width - 2 * OUTER * u,
    h: (AREA_H - 2 * OUTER) * u,
    r: BAND_R * u,
  };
  const colW = band.w / logos.length;
  const pillW = PILL_W * u;
  const pillH = PILL_H * u;
  const pillY = band.y + (band.h - pillH) / 2;
  const slots = logos.map((logo, i) => {
    const colX = band.x + i * colW;
    const textW = logo.textW || 0;
    const groupW = pillW + (textW ? TEXT_GAP * u + textW : 0);
    const pillX = Math.max(colX + COL_PAD * u, colX + (colW - groupW) / 2);
    const size = fitLogo(logo, (PILL_W - 2 * LOGO_PAD_X) * u, (PILL_H - 2 * LOGO_PAD_Y) * u);
    return {
      pill: { x: pillX, y: pillY, w: pillW, h: pillH, r: PILL_R * u },
      logo: { x: pillX + (pillW - size.w) / 2, y: pillY + (pillH - size.h) / 2, ...size },
      text: { x: pillX + pillW + TEXT_GAP * u, y: pillY + pillH / 2 - (logo.textH || 0) / 2 },
    };
  });
  const separators = logos.slice(1).map((_, i) => ({
    x: band.x + (i + 1) * colW - (SEP_W * u) / 2,
    y: band.y + SEP_INSET * u,
    w: SEP_W * u,
    h: band.h - 2 * SEP_INSET * u,
  }));
  return {
    width,
    height: height + AREA_H * u,
    area: { y: height, h: AREA_H * u },
    band,
    separators,
    slots,
  };
}

/**
 * Le texte tel quel s'il tient dans `max`, sinon coupé et terminé par « … ».
 *
 * @param {string} text
 * @param {number} max
 * @param {(text: string) => number} measure
 * @returns {string}
 */
export function ellipsize(text, max, measure) {
  if (measure(text) <= max) return text;
  const chars = Array.from(text);
  while (chars.length && measure(`${chars.join('').trimEnd()}…`) > max) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/**
 * Corps et texte d'une légende : le corps plein, réduit jusqu'à 72 % pour
 * qu'elle tienne (un nom de tag fait jusqu'à 32 caractères), puis coupée par
 * « … » s'il le faut encore.
 *
 * @param {string} text
 * @param {number} max - largeur disponible
 * @param {number} size - corps plein
 * @param {(text: string, size: number) => number} measure
 * @returns {{text: string, size: number}}
 */
export function fitCaption(text, max, size, measure) {
  const width = measure(text, size);
  const fitted = width <= max ? size : Math.max(size * CAPTION_MIN_SCALE, (size * max) / width);
  return { size: fitted, text: ellipsize(text, max, (t) => measure(t, fitted)) };
}

/**
 * Le nom du tag, sur deux lignes au plus : entier s'il tient, sinon coupé
 * entre deux mots, la seconde ligne finie par « … » s'il le faut. Un seul mot
 * trop long se réduit, puis se coupe (fitCaption).
 *
 * @param {string} text
 * @param {number} max - largeur disponible
 * @param {number} size - corps plein
 * @param {(text: string, size: number) => number} measure
 * @returns {{size: number, lines: string[]}}
 */
export function wrapName(text, max, size, measure) {
  const name = String(text || '').trim();
  if (!name) return { size, lines: [] };
  if (measure(name, size) <= max) return { size, lines: [name] };
  const words = name.split(/\s+/);
  let first = '';
  let i = 0;
  for (; i < words.length; i += 1) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (measure(next, size) > max) break;
    first = next;
  }
  if (!first) {
    const fit = fitCaption(name, max, size, measure);
    return { size: fit.size, lines: [fit.text] };
  }
  const rest = ellipsize(words.slice(i).join(' '), max, (t) => measure(t, size));
  return { size, lines: [first, rest] };
}

// Luminance relative (WCAG) d'un canal sRGB 0–255, précalculée.
const LINEAR = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const rgb = (r, g, b) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;

/**
 * Les couleurs du bandeau, LUES dans le dessin : `accent`, la teinte sombre
 * la plus présente (cf. ACCENT_*), un gris neutre sans elle ; `surround`, la
 * moyenne du bord bas du dessin, pour que l'espace autour de la bande le
 * prolonge.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image - ImageData du dessin
 * @returns {{accent: string, surround: string}}
 */
export function bandColors({ data, width, height }) {
  const bins = new Map();
  let sampled = 0;
  for (let i = 0; i < data.length; i += 4 * SAMPLE_STEP) {
    sampled += 1;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) < ACCENT_MIN_CHROMA) continue;
    if (0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b] >= ACCENT_MAX_LUMINANCE)
      continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    bin.n += 1;
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bins.set(key, bin);
  }
  let best = null;
  for (const bin of bins.values()) if (!best || bin.n > best.n) best = bin;
  const accent =
    best && best.n >= sampled * ACCENT_MIN_SHARE
      ? rgb(best.r / best.n, best.g / best.n, best.b / best.n)
      : FALLBACK_ACCENT;

  const rows = Math.min(SURROUND_ROWS, height);
  const sum = [0, 0, 0];
  for (let i = (height - rows) * width * 4; i < data.length; i += 4) {
    sum[0] += data[i];
    sum[1] += data[i + 1];
    sum[2] += data[i + 2];
  }
  const count = rows * width;
  const surround = count ? rgb(sum[0] / count, sum[1] / count, sum[2] / count) : FALLBACK_SURROUND;
  return { accent, surround };
}

/** Les couleurs, ou les neutres si le canvas refuse de rendre ses pixels. */
function readBandColors(ctx, width, height) {
  try {
    return bandColors(ctx.getImageData(0, 0, width, height));
  } catch {
    return { accent: FALLBACK_ACCENT, surround: FALLBACK_SURROUND };
  }
}

/** Rectangle arrondi plein — `arcTo`, que tous les moteurs connaissent. */
function fillRounded(ctx, { x, y, w, h, r }) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

/** @param {string} src @returns {Promise<HTMLImageElement>} */
function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image_unreadable'));
    img.src = src;
  });
}

function createCanvasElement(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}

function pageFontFamily() {
  if (typeof document === 'undefined' || !document.body) return 'sans-serif';
  return getComputedStyle(document.body).fontFamily || 'sans-serif';
}

/** Taille propre d'un logo pour la mise en page : celle du `viewBox` pour un SVG qui n'en a pas. */
function ownSize(src, img) {
  const svg = isSvgDataUrl(src);
  if (svg && !svgHasOwnSize(src)) {
    const ratio = svgRatio(src);
    return { w: ratio, h: ratio ? 1 : 0, svg };
  }
  return { w: img.naturalWidth || img.width || 0, h: img.naturalHeight || img.height || 0, svg };
}

/**
 * Compose le dessin et son bandeau de logos.
 *
 * @param {string} imageDataUrl - l'image du modèle
 * @param {Array<{src: string, label: string, name: string}>} entries - cf. logoBandEntries
 * @param {{loadImage?: Function, createCanvas?: Function, fontFamily?: string}} [deps] - pour les tests
 * @returns {Promise<string>} data URL PNG ; l'image d'origine sans logo lisible
 */
export async function composeWithLogoBand(imageDataUrl, entries, deps = {}) {
  if (!imageDataUrl || !entries?.length) return imageDataUrl;
  const {
    loadImage = loadImageElement,
    createCanvas = createCanvasElement,
    fontFamily = pageFontFamily(),
  } = deps;
  const [base, ...images] = await Promise.all([
    loadImage(imageDataUrl),
    ...entries.map((entry) => loadImage(entry.src).catch(() => null)),
  ]);
  const logos = entries
    .map((entry, i) => ({ ...entry, img: images[i] }))
    .filter((logo) => logo.img);
  if (!logos.length) return imageDataUrl;

  const width = base.naturalWidth || base.width;
  const height = base.naturalHeight || base.height;
  const u = width / REF_WIDTH;
  const sizes = logos.map((logo) => ownSize(logo.src, logo.img));
  const frame = logoBandLayout({ width, height, logos: sizes });

  const canvas = createCanvas(frame.width, frame.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');
  ctx.drawImage(base, 0, 0, width, height);
  const colors = readBandColors(ctx, width, height);

  // Les textes d'abord : leur largeur place la pastille dans sa colonne.
  const nameFont = (size) => `600 ${size}px ${fontFamily}`;
  // La police de l'application, chargée avant de l'employer : sans quoi les
  // textes partiraient avec celle de repli.
  if (typeof document !== 'undefined')
    await document.fonts?.load?.(nameFont(NAME_SIZE * u)).catch(() => {});
  const tracking = (on) => {
    ctx.letterSpacing = on ? `${LABEL_TRACK * u}px` : '0px';
  };
  const measureLabel = (text, size) => {
    ctx.font = `600 ${size}px ${fontFamily}`;
    tracking(true);
    const w = ctx.measureText(text).width;
    tracking(false);
    return w;
  };
  const measureName = (text, size) => {
    ctx.font = nameFont(size);
    return ctx.measureText(text).width;
  };
  const textMax = logoBandTextMax(width, logos.length);
  const captions = logos.map((logo) => {
    const label = fitCaption(
      String(logo.label || '').toLocaleUpperCase(),
      textMax,
      LABEL_SIZE * u,
      measureLabel,
    );
    const name = wrapName(logo.name, textMax, NAME_SIZE * u, measureName);
    const labelW = measureLabel(label.text, label.size);
    const nameW = Math.max(0, ...name.lines.map((line) => measureName(line, name.size)));
    const lineH = (NAME_LINE * name.size) / NAME_SIZE;
    return {
      label,
      name,
      lineH,
      w: Math.max(labelW, nameW),
      h: label.size + (name.lines.length ? LABEL_GAP * u + name.lines.length * lineH : 0),
    };
  });
  const geo = logoBandLayout({
    width,
    height,
    logos: sizes.map((size, i) => ({ ...size, textW: captions[i].w, textH: captions[i].h })),
  });

  // Un SVG sans taille propre se peint à la taille de sa boîte, donnée
  // explicitement : tous les moteurs ne savent pas peindre un SVG sans
  // taille (svg.js). Rechargé une fois, à cette taille.
  const drawn = await Promise.all(
    logos.map((logo, i) =>
      isSvgDataUrl(logo.src) && !svgHasOwnSize(logo.src)
        ? loadImage(svgWithSize(logo.src, geo.slots[i].logo.w, geo.slots[i].logo.h)).catch(
            () => logo.img,
          )
        : logo.img,
    ),
  );

  ctx.fillStyle = colors.surround;
  ctx.fillRect(0, geo.area.y, geo.width, geo.area.h);
  ctx.fillStyle = colors.accent;
  fillRounded(ctx, geo.band);
  ctx.fillStyle = SEP_COLOR;
  geo.separators.forEach((sep) => ctx.fillRect(sep.x, sep.y, sep.w, sep.h));

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  geo.slots.forEach((slot, i) => {
    ctx.fillStyle = PILL_COLOR;
    fillRounded(ctx, slot.pill);
    ctx.drawImage(drawn[i], slot.logo.x, slot.logo.y, slot.logo.w, slot.logo.h);
    const { label, name, lineH } = captions[i];
    // Lignes posées sur leur ligne de base : ~80 % du corps sous leur haut.
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = `600 ${label.size}px ${fontFamily}`;
    tracking(true);
    ctx.fillText(label.text, slot.text.x, slot.text.y + label.size * 0.8);
    tracking(false);
    ctx.fillStyle = NAME_COLOR;
    ctx.font = nameFont(name.size);
    name.lines.forEach((line, k) => {
      const top = slot.text.y + label.size + LABEL_GAP * u + k * lineH;
      ctx.fillText(line, slot.text.x, top + (lineH + name.size * 0.7) / 2);
    });
  });
  return canvas.toDataURL('image/png');
}

/** Mêmes logos, mêmes légendes — comparés par identité (data URL de plusieurs centaines de Ko). */
function sameEntries(a, b) {
  return (
    !!a &&
    !!b &&
    a.length === b.length &&
    a.every(
      (entry, i) =>
        entry.src === b[i].src && entry.label === b[i].label && entry.name === b[i].name,
    )
  );
}

/**
 * L'image à MONTRER, en store : la brute tout de suite, la composée dès
 * qu'elle est prête. Une composition périmée (autre réunion, autres logos
 * entre-temps) ne remplace jamais la suivante ; un échec laisse la brute.
 * Pour le même dessin, la composée précédente reste affichée pendant qu'on
 * en prépare une nouvelle (un logo arrivé après coup) : pas de clignotement.
 *
 * @param {typeof composeWithLogoBand} [compose]
 * @returns {{subscribe: Function, update: (base: string, entries: Array<{src: string, label: string, name: string}>) => Promise<void>}}
 */
export function createLogoBandComposer(compose = composeWithLogoBand) {
  const shown = writable('');
  let token = 0;
  let lastBase = null;
  let lastEntries = null;
  return {
    subscribe: shown.subscribe,
    update(base, entries) {
      const list = Array.isArray(entries) ? entries : [];
      if (base === lastBase && sameEntries(list, lastEntries)) return Promise.resolve();
      const newBase = base !== lastBase;
      lastBase = base;
      lastEntries = list;
      const current = ++token;
      if (!base || !list.length) {
        shown.set(base || '');
        return Promise.resolve();
      }
      if (newBase) shown.set(base);
      return compose(base, list).then(
        (url) => {
          if (current === token) shown.set(url || base);
        },
        () => {
          if (current === token) shown.set(base);
        },
      );
    },
  };
}
