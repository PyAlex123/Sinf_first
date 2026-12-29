/**
 * What a page of the author's engine may do (ADR-041): run what is written in it, and nothing from
 * outside — no network, no forms, no other pages. The page carries the policy itself, and the server
 * sends it again as a header, with `sandbox`: then the page has no origin of ours in any window.
 */
export const FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * A site the children work in — the training mail, the training internet (stage 13, L5), the training
 * Windows (stage 14). The same walls, but its own pictures and a search form that leads to its own
 * pages.
 */
export const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src 'self' data:",
  'font-src data:',
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');
