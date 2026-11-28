// Notebook Centre's colour picker, server-rendered on the product page (28 Nov 2026):
//   <input type="radio" ... name="color-options" ...> <label ... title="Teal" data-label="Teal">
export function nbcColours(html) {
  const out = [];
  for (const m of String(html).matchAll(/name="color-options"[^>]*>\s*<label\b[^>]*\bdata-label="([^"]+)"/g)) {
    const c = m[1].replace(/&amp;/g, '&').replace(/[|,]/g, ' ').trim();
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}
