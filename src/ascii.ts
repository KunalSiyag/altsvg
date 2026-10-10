import { wrapText, ellipsize } from "./wrapText";
import { measureCells } from "./measure";
import { escapeXML } from "./escape";

// A monospace cell is ~0.6em wide in every common monospace font. Each run of
// characters is also drawn with an explicit textLength, so the grid stays
// aligned even when the viewer's font is slightly wider or narrower.
const CELL_WIDTH = 0.6;
const LINE_HEIGHT = 1.2;
const MIN_COLS = 10;
const MIN_ROWS = 3;

export const ASCII_FONT_FAMILY = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

export interface AsciiOptions {
  /** Preferred font size in px. Default 12. */
  fontSize?: number;
  /** Smallest font size before truncating. Default 9. */
  minFontSize?: number;
  /** Tag drawn into the top border, as in `+-[ alt ]---+`. `null` for none. Default "alt". */
  label?: string | null;
  /** Draw the pixel size into the bottom border, as in `--- 400x250 --+`. Default true. */
  showSize?: boolean;
}

/** What each grid cell holds: nothing, part of the frame, or part of the alt text. */
const enum Kind {
  Empty = 0,
  Frame = 1,
  Text = 2,
}

interface Cell {
  ch: string; // "" for the second half of a wide character
  kind: Kind;
}

export interface AsciiLayout {
  cols: number;
  rows: number;
  fontSize: number;
  /** The grid as plain text, one string per row. */
  lines: string[];
  truncated: boolean;
  cells: Cell[][];
}

function blankGrid(cols: number, rows: number): Cell[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, (): Cell => ({ ch: " ", kind: Kind.Empty })));
}

/** Write `text` into `row` starting at `col`, giving wide characters two cells. */
function put(row: Cell[], col: number, text: string, kind: Kind): void {
  let c = col;
  for (const ch of text) {
    const w = measureCells(ch);
    if (w === 0) {
      // Combining mark: attach to the previous character.
      if (c > col) row[c - 1].ch += ch;
      continue;
    }
    if (c + w > row.length) break;
    row[c] = { ch, kind };
    if (w === 2) row[c + 1] = { ch: "", kind };
    c += w;
  }
}

function drawFrame(grid: Cell[][], label: string | null, sizeTag: string | null): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const top = grid[0];
  const bottom = grid[rows - 1];

  for (let c = 0; c < cols; c++) {
    const corner = c === 0 || c === cols - 1;
    top[c] = { ch: corner ? "+" : "-", kind: Kind.Frame };
    bottom[c] = { ch: corner ? "+" : "-", kind: Kind.Frame };
  }
  for (let r = 1; r < rows - 1; r++) {
    grid[r][0] = { ch: "|", kind: Kind.Frame };
    grid[r][cols - 1] = { ch: "|", kind: Kind.Frame };
  }

  if (label) {
    const tag = `[ ${label} ]`;
    if (measureCells(tag) + 6 <= cols) put(top, 2, tag, Kind.Frame);
  }
  if (sizeTag) {
    const tag = ` ${sizeTag} `;
    const w = measureCells(tag);
    if (w + 6 <= cols) put(bottom, cols - 3 - w, tag, Kind.Frame);
  }
}

/**
 * Lay out an ASCII-art placeholder that fills a `width` × `height` px box:
 * a `+---+` frame with the alt text centred inside. Tries the preferred font
 * size first, steps down to the minimum, then truncates. Returns `null` when
 * the box is too small for a readable grid.
 */
export function layoutAscii(
  width: number,
  height: number,
  text: string,
  options: AsciiOptions = {}
): AsciiLayout | null {
  const maxSize = Math.max(options.fontSize ?? 12, 1);
  const minSize = Math.min(Math.max(options.minFontSize ?? 9, 1), maxSize);
  const label = options.label === undefined ? "alt" : options.label;
  const sizeTag = options.showSize === false ? null : `${Math.round(width)}x${Math.round(height)}`;

  const gridFor = (size: number) => {
    const cols = Math.floor(width / (size * CELL_WIDTH));
    const rows = Math.floor(height / (size * LINE_HEIGHT));
    // One cell of frame plus two of margin on each side; a blank row above and
    // below the text when there is room for it.
    const innerCols = cols - 6;
    const maxLines = rows >= 7 ? rows - 4 : rows - 2;
    return { cols, rows, innerCols, maxLines };
  };

  const build = (size: number, cols: number, rows: number, lines: string[], truncated: boolean): AsciiLayout => {
    const grid = blankGrid(cols, rows);
    drawFrame(grid, label, sizeTag);
    const start = Math.floor((rows - lines.length) / 2);
    lines.forEach((line, i) => {
      put(grid[start + i], Math.floor((cols - measureCells(line)) / 2), line, Kind.Text);
    });
    return {
      cols,
      rows,
      fontSize: size,
      truncated,
      cells: grid,
      lines: grid.map((row) => row.map((cell) => cell.ch).join("")),
    };
  };

  for (let size = maxSize; size >= minSize; size--) {
    const g = gridFor(size);
    if (g.cols < MIN_COLS || g.rows < MIN_ROWS) continue;
    const lines = wrapText(text, g.innerCols, measureCells);
    if (lines.length <= g.maxLines) return build(size, g.cols, g.rows, lines, false);
  }

  const g = gridFor(minSize);
  if (g.cols < MIN_COLS || g.rows < MIN_ROWS) return null;
  const lines = wrapText(text, g.innerCols, measureCells).slice(0, g.maxLines);
  lines[lines.length - 1] = ellipsize(lines[lines.length - 1], g.innerCols, measureCells);
  return build(minSize, g.cols, g.rows, lines, true);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Render an ASCII layout as SVG elements (without the outer <svg>). Each run
 * of characters is pinned to its grid position with `x` and `textLength`, so
 * the frame lines up in any monospace font.
 */
export function renderAsciiBody(
  layout: AsciiLayout,
  width: number,
  height: number,
  colors: { text: string; frame: string | null; fontFamily: string }
): string {
  const size = layout.fontSize;
  const cw = size * CELL_WIDTH;
  const lh = size * LINE_HEIGHT;
  const ox = (width - layout.cols * cw) / 2;
  const oy = (height - layout.rows * lh) / 2;

  const runs: Record<Kind.Frame | Kind.Text, string[]> = { [Kind.Frame]: [], [Kind.Text]: [] };

  layout.cells.forEach((row, r) => {
    const y = round(oy + r * lh + lh / 2 + size * 0.35);
    let c = 0;
    while (c < row.length) {
      const kind = row[c].kind;
      if (kind === Kind.Empty) {
        c++;
        continue;
      }
      let end = c;
      let text = "";
      while (end < row.length && row[end].kind === kind) text += row[end++].ch;
      const span = end - c;
      const x = round(ox + c * cw);
      const fit = span > 1 ? ` textLength="${round(span * cw)}" lengthAdjust="spacingAndGlyphs"` : "";
      runs[kind].push(`<text x="${x}" y="${y}"${fit}>${escapeXML(text)}</text>`);
      c = end;
    }
  });

  const font = `font-family="${escapeXML(colors.fontFamily)}" font-size="${size}" xml:space="preserve" style="white-space:pre"`;
  const frame =
    colors.frame != null && runs[Kind.Frame].length
      ? `<g ${font} fill="${escapeXML(colors.frame)}">${runs[Kind.Frame].join("")}</g>`
      : "";
  const text = runs[Kind.Text].length
    ? `<g ${font} font-weight="700" fill="${escapeXML(colors.text)}">${runs[Kind.Text].join("")}</g>`
    : "";
  return frame + text;
}
