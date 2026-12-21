/**
 * Logos SVG en data URL — ce qu'il faut savoir pour les PEINDRE (canvas,
 * html2canvas) sans les déformer.
 *
 * Le cas courant d'un logo SVG : un `viewBox` seul, sans `width` ni `height`.
 * À l'écran, aucun souci. Peint, il n'a pas de taille propre : html2canvas le
 * dessinait à une taille nulle, et le PNG sortait SANS logo (constaté au banc
 * d'essai, cf. exportPng.js) ; Firefox est connu pour refuser un tel SVG dans
 * `drawImage`. Chromium et WebKit, eux, le peignent juste (mesuré le
 * 2026-12-16 : proportions tirées du `viewBox`). Ce module lit ses proportions
 * dans le `viewBox` et lui donne une taille explicite, sans toucher à son
 * dessin — ce qui ne dépend plus d'aucun moteur.
 */

const SVG_DATA_URL = /^data:image\/svg\+xml([^,]*),(.*)$/s;
const ROOT = /<svg\b[^>]*>/i;

/**
 * `meta` : ce qui sépare le type de la virgule (`;base64`, `;charset=utf-8`…),
 * rendu tel quel au réencodage.
 * @returns {{base64: boolean, meta: string, text: string}|null}
 */
function decode(src) {
  const m = SVG_DATA_URL.exec(String(src || ''));
  if (!m) return null;
  const base64 = /;base64$/i.test(m[1]);
  try {
    return { base64, meta: m[1], text: base64 ? atob(m[2]) : decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

/** Valeur d'un attribut de la racine `<svg>`, ou ''. */
function rootAttr(root, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(root);
  return m ? (m[2] ?? m[3] ?? '').trim() : '';
}

/** @param {string} src @returns {boolean} une data URL SVG */
export function isSvgDataUrl(src) {
  return /^data:image\/svg\+xml[;,]/i.test(String(src || ''));
}

/**
 * Proportions (largeur / hauteur) lues dans le `viewBox`, 0 si illisibles.
 * @param {string} src
 * @returns {number}
 */
export function svgRatio(src) {
  const text = decode(src)?.text || '';
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  return box && Number(box[2]) > 0 ? Number(box[1]) / Number(box[2]) : 0;
}

/**
 * Le SVG a-t-il une taille propre — `width` ET `height` sur sa racine, ni
 * vides ni en pourcentage ?
 * @param {string} src
 * @returns {boolean}
 */
export function svgHasOwnSize(src) {
  const root = ROOT.exec(decode(src)?.text || '')?.[0] || '';
  const sized = (v) => !!v && !v.endsWith('%');
  return sized(rootAttr(root, 'width')) && sized(rootAttr(root, 'height'));
}

/**
 * Le même SVG, avec `width` et `height` explicites sur sa racine. Rendu tel
 * quel s'il n'a pas de `viewBox` (sans lui, changer la taille rognerait le
 * dessin au lieu de le mettre à l'échelle) ou s'il est illisible.
 *
 * @param {string} src
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
export function svgWithSize(src, width, height) {
  const svg = decode(src);
  const root = svg && ROOT.exec(svg.text)?.[0];
  if (!root || !rootAttr(root, 'viewBox')) return src;
  const sized = root
    .replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/^<svg\b/i, `<svg width="${Math.round(width)}" height="${Math.round(height)}"`);
  // Remplacement par fonction : un `$&` du SVG resterait tel quel.
  const text = svg.text.replace(root, () => sized);
  return `data:image/svg+xml${svg.meta},${svg.base64 ? btoa(text) : encodeURIComponent(text)}`;
}
