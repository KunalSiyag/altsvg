// Approximate text measurement without a DOM or font files.
//
// Widths for printable ASCII come from the Helvetica AFM metrics (units per
// 1000 em). Arial and Liberation Sans are metric-compatible with Helvetica, so
// these are accurate for the default font stack and a fair estimate for other
// sans-serif fonts. A safety factor is applied because overestimating only
// wraps a little earlier, while underestimating lets text spill outside the box.

// prettier-ignore
const ASCII_WIDTHS: number[] = [
  // ' '  !    "    #    $    %    &    '    (    )    *    +    ,    -    .    /
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  // 0-9
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  // :  ;    <    =    >    ?    @
  278, 278, 584, 584, 584, 556, 1015,
  // A-Z
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  // [  \    ]    ^    _    `
  278, 278, 278, 469, 556, 333,
  // a-z
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,
  556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  // {  |    }    ~
  334, 260, 334, 584,
];

const SAFETY_FACTOR = 1.08;
const DEFAULT_WIDTH = 0.6; // unknown narrow scripts (Latin-1, Cyrillic, Greek, Arabic, ...)
const WIDE_WIDTH = 1.0; // CJK ideographs, Hangul, full-width forms, emoji

function isZeroWidth(cp: number): boolean {
  return (
    (cp >= 0x0300 && cp <= 0x036f) || // combining diacritical marks
    (cp >= 0x200b && cp <= 0x200f) || // zero-width space/joiners, LRM/RLM
    (cp >= 0xfe00 && cp <= 0xfe0f) || // variation selectors
    cp === 0xfeff
  );
}

function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0xa4cf) || // CJK radicals .. Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compatibility forms
    (cp >= 0xff00 && cp <= 0xff60) || // full-width forms
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) || // emoji & pictographs
    (cp >= 0x20000 && cp <= 0x3fffd) // CJK extension planes
  );
}

/** Width of a single character, in em. */
export function charWidth(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp >= 32 && cp <= 126) return ASCII_WIDTHS[cp - 32] / 1000;
  if (isZeroWidth(cp)) return 0;
  if (isWide(cp)) return WIDE_WIDTH;
  return DEFAULT_WIDTH;
}

/** Estimated rendered width of `text` in pixels at the given font size. */
export function measureText(text: string, fontSize: number): number {
  let em = 0;
  for (const char of text) em += charWidth(char);
  return em * fontSize * SAFETY_FACTOR;
}

/** Monospace cells a character occupies: 2 for wide (CJK, emoji), 0 for combining marks, else 1. */
export function cellWidth(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (isZeroWidth(cp)) return 0;
  return isWide(cp) ? 2 : 1;
}

/** Width of `text` in monospace cells. */
export function measureCells(text: string): number {
  let cells = 0;
  for (const char of text) cells += cellWidth(char);
  return cells;
}
