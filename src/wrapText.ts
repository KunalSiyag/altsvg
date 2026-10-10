export type Measure = (text: string) => number;

/**
 * Split text into user-perceived characters so that a hard break never
 * separates a base letter from its combining marks or an emoji sequence.
 */
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/** Break a single word that is wider than `maxWidth` into pieces that fit. */
function breakWord(word: string, maxWidth: number, measure: Measure): string[] {
  const pieces: string[] = [];
  let current = "";

  for (const g of graphemes(word)) {
    if (current && measure(current + g) > maxWidth) {
      pieces.push(current);
      current = g;
    } else {
      current += g;
    }
  }

  if (current) pieces.push(current);
  return pieces;
}

/**
 * Greedy word wrap. Lines are filled word by word until the next word would
 * exceed `maxWidth`; words that are wider than a whole line on their own
 * (long URLs, file names, CJK text without spaces) are broken by character.
 *
 * Operates on raw (unescaped) text so widths reflect what is rendered.
 */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) lines.push(current);

    if (measure(word) <= maxWidth) {
      current = word;
    } else {
      const pieces = breakWord(word, maxWidth, measure);
      current = pieces.pop() ?? "";
      lines.push(...pieces);
    }
  }

  if (current) lines.push(current);
  return lines;
}

/**
 * Shorten `line` so that `line + "…"` fits in `maxWidth`, preferring to cut
 * at a word boundary when that does not waste too much space.
 */
export function ellipsize(line: string, maxWidth: number, measure: Measure): string {
  const ellipsis = "…";
  const chars = graphemes(line);

  while (chars.length && measure(chars.join("") + ellipsis) > maxWidth) {
    chars.pop();
  }

  let result = chars.join("").trimEnd();
  const lastSpace = result.lastIndexOf(" ");
  if (lastSpace > result.length * 0.6) result = result.slice(0, lastSpace);

  return result.replace(/[\s.,;:\-–—]+$/, "") + ellipsis;
}
