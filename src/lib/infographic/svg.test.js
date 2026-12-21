import { describe, it, expect } from 'vitest';
import { isSvgDataUrl, svgHasOwnSize, svgRatio, svgWithSize } from './svg.js';

const b64 = (text) => `data:image/svg+xml;base64,${btoa(text)}`;
const textOf = (src) => atob(src.split(',')[1]);
const VIEWBOX_ONLY =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><path stroke-width="2" d="M0 0"/></svg>';

describe('logos SVG', () => {
  it('reconnaît une data URL SVG', () => {
    expect(isSvgDataUrl(b64(VIEWBOX_ONLY))).toBe(true);
    expect(isSvgDataUrl('data:image/png;base64,iVBORw0KGgo')).toBe(false);
  });

  it('proportions lues dans le viewBox, en base64 comme en clair', () => {
    expect(svgRatio(b64(VIEWBOX_ONLY))).toBe(4);
    expect(svgRatio(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(VIEWBOX_ONLY)}`)).toBe(
      4,
    );
    expect(svgRatio('data:image/png;base64,iVBORw0KGgo')).toBe(0);
  });

  it('taille propre : width ET height, hors pourcentage', () => {
    expect(svgHasOwnSize(b64(VIEWBOX_ONLY))).toBe(false);
    expect(svgHasOwnSize(b64('<svg width="40" height="10"></svg>'))).toBe(true);
    expect(svgHasOwnSize(b64('<svg width="100%" height="100%" viewBox="0 0 4 1"></svg>'))).toBe(
      false,
    );
  });

  it('donne une taille explicite à la racine, sans toucher au dessin', () => {
    const sized = svgWithSize(b64(VIEWBOX_ONLY), 360, 90);
    expect(svgHasOwnSize(sized)).toBe(true);
    expect(textOf(sized)).toBe(
      '<svg width="360" height="90" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><path stroke-width="2" d="M0 0"/></svg>',
    );
    const percent = svgWithSize(b64('<svg width="100%" viewBox="0 0 4 1"><g/></svg>'), 40, 10);
    expect(textOf(percent)).toBe('<svg width="40" height="10" viewBox="0 0 4 1"><g/></svg>');
  });

  it('sans viewBox, ou illisible : rendu tel quel', () => {
    const noViewBox = b64('<svg><rect/></svg>');
    expect(svgWithSize(noViewBox, 40, 10)).toBe(noViewBox);
    expect(svgWithSize('data:image/svg+xml;base64,%%%', 40, 10)).toBe(
      'data:image/svg+xml;base64,%%%',
    );
  });
});
