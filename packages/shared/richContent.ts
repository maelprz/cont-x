import DOMPurify from 'dompurify';

// Existing plain text, including literal C/HTML tags, is never interpreted as markup.
export const HTML_CONTENT_PREFIX = '<!--contx:html:v1-->';
export const MAX_HTML_LENGTH = 2_000_000;
export const isHtmlContent = (value: string) => value.startsWith(HTML_CONTENT_PREFIX);
export const htmlSource = (value: string) => isHtmlContent(value) ? value.slice(HTML_CONTENT_PREFIX.length) : value;
export const withHtmlContent = (value: string) => HTML_CONTENT_PREFIX + value;
export const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const toHtmlContent = (value: string) => isHtmlContent(value) ? value : withHtmlContent(escapeHtml(value).replace(/\n/g, '<br>'));

export function sanitizeQuestionHtml(source: string): string {
  if (source.length > MAX_HTML_LENGTH || !DOMPurify.isSupported) return '';
  const fragment = DOMPurify.sanitize(source, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'code', 'pre', 'blockquote',
      'ul', 'ol', 'li', 'h3', 'h4', 'div', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption', 'img',
      'svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'title', 'desc'],
    ALLOWED_ATTR: ['src', 'alt', 'width', 'height', 'colspan', 'rowspan', 'viewBox', 'xmlns', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
      'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'stroke', 'stroke-width', 'transform', 'text-anchor', 'font-size'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM_FRAGMENT: true,
  });
  // Embedded raster diagrams work offline. External resources and SVG references are excluded.
  fragment.querySelectorAll('img').forEach(img => {
    if (!/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(img.getAttribute('src') ?? '')) img.remove();
  });
  fragment.querySelectorAll('[fill], [stroke]').forEach(element => {
    for (const attribute of ['fill', 'stroke']) {
      const value = element.getAttribute(attribute);
      if (value && !/^(?:#[\da-f]{3,8}|[a-z]+)$/i.test(value)) element.removeAttribute(attribute);
    }
  });
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

export function questionContentText(value: string): string {
  if (!isHtmlContent(value)) return value;
  const container = document.createElement('div');
  container.innerHTML = sanitizeQuestionHtml(htmlSource(value));
  container.querySelectorAll('br, p, div, li, tr').forEach(element => element.append(document.createTextNode('\n')));
  return container.textContent?.trim() ?? '';
}

export function hasQuestionContent(value: string): boolean {
  if (!isHtmlContent(value)) return Boolean(value.trim());
  const clean = sanitizeQuestionHtml(htmlSource(value));
  return Boolean(questionContentText(withHtmlContent(clean)).trim() || /<(?:img|svg)\b/.test(clean));
}
