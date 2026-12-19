const SVG_NS = 'http://www.w3.org/2000/svg';

function svgPath(d: string): SVGPathElement {
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  return path;
}

function svgCircle(cx: number, cy: number, r: number): SVGCircleElement {
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', String(cx));
  circle.setAttribute('cy', String(cy));
  circle.setAttribute('r', String(r));
  return circle;
}

function createIcon(children: SVGElement[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.append(...children);
  return svg;
}

/** Icono de altavoz trazado en código; relevante para el estado de sonido y sin peticiones extra. */
export function speakerIcon(on: boolean): SVGSVGElement {
  const children: SVGElement[] = [svgPath('M4 9h4l5-4v14l-5-4H4z')];
  if (on) {
    children.push(svgPath('M16 9a4 4 0 0 1 0 6'));
    children.push(svgPath('M18.5 6.5a7.5 7.5 0 0 1 0 11'));
  } else {
    children.push(svgPath('M16 9l5 5'));
    children.push(svgPath('M21 9l-5 5'));
  }
  return createIcon(children);
}

/** Sol o luna según el tema activo; el nombre accesible vive en el botón. */
export function themeIcon(dark: boolean): SVGSVGElement {
  if (dark) {
    return createIcon([svgPath('M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z')]);
  }
  return createIcon([
    svgCircle(12, 12, 4),
    svgPath('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  ]);
}
