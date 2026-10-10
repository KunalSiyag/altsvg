import { wrapText, ellipsize } from "./wrapText";
import { escapeXML, stripInvalidXMLChars } from "./escape";
import { measureText } from "./measure";
import { layoutAscii, renderAsciiBody, ASCII_FONT_FAMILY } from "./ascii";

export interface AltSVGOptions {
  /** Preferred font size in px. Shrunk down to `minFontSize` if the text does not fit. Default 14. */
  fontSize?: number;
  /** Smallest font size to use before truncating with an ellipsis. Default 9. */
  minFontSize?: number;
  /** Line height as a multiple of the font size. Default 1.3. */
  lineHeight?: number;
  /** Inner padding in px. Clamped to 10% of the smaller side for small images. Default 8. */
  padding?: number;
  /** CSS font-family list. The default stack matches the built-in width metrics. */
  fontFamily?: string;
  /** Background fill. Use "none" for a transparent placeholder. Default "#f8f9fa". */
  background?: string;
  /** Text color. Default "#54595d". */
  textColor?: string;
  /** 1px border color, or `null` for no border. Default "#c8ccd1". */
  borderColor?: string | null;
  /** Text shown when `altText` is empty. Default "Image unavailable". */
  fallbackText?: string;
  /**
   * "plain" draws centred sans-serif text. "ascii" draws a printed, terminal-style
   * placeholder: a `+--[ alt ]--+` frame in monospace with the alt text inside.
   * Default "plain".
   */
  style?: "plain" | "ascii";
  /** ASCII style only: tag in the top border, or `null` for none. Default "alt". */
  label?: string | null;
  /** ASCII style only: draw the pixel size into the bottom border. Default true. */
  showSize?: boolean;
}

const DEFAULTS: Required<AltSVGOptions> = {
  fontSize: 14,
  minFontSize: 9,
  lineHeight: 1.3,
  padding: 8,
  fontFamily: 'Arial, Helvetica, "Liberation Sans", sans-serif',
  background: "#f8f9fa",
  textColor: "#54595d",
  borderColor: "#c8ccd1",
  fallbackText: "Image unavailable",
  style: "plain",
  label: "alt",
  showSize: true,
};

// In the ASCII style the frame is drawn with characters, so it needs more
// contrast than the 1px border of the plain style.
const ASCII_FRAME_COLOR = "#8a9399";
const ASCII_FONT_SIZE = 12;

// Fewest characters worth showing before an ellipsis.
const MIN_VISIBLE_CHARS = 3;

export interface TextLayout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  truncated: boolean;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function assertDimension(name: string, value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

/** Collapse whitespace and drop characters that cannot appear in XML. */
export function normalizeAltText(text: string | null | undefined): string {
  return stripInvalidXMLChars(text ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Work out the font size and lines needed to fit `text` inside a box of the
 * given inner size. Tries the preferred font size first, steps down to the
 * minimum, and finally truncates the last visible line with an ellipsis.
 * Returns no lines when the box is too small to hold even one line.
 */
export function layoutText(
  text: string,
  innerWidth: number,
  innerHeight: number,
  opts: Pick<Required<AltSVGOptions>, "fontSize" | "minFontSize" | "lineHeight">
): TextLayout {
  const maxSize = Math.max(opts.fontSize, 1);
  const minSize = Math.min(Math.max(opts.minFontSize, 1), maxSize);

  for (let size = maxSize; size >= minSize; size--) {
    const measure = (s: string) => measureText(s, size);
    const lines = wrapText(text, innerWidth, measure);
    const lineHeight = size * opts.lineHeight;
    // The last line only needs the glyph height, not the full line gap.
    const blockHeight = (lines.length - 1) * lineHeight + size;
    if (blockHeight <= innerHeight) {
      return { lines, fontSize: size, lineHeight, truncated: false };
    }
  }

  const size = minSize;
  const lineHeight = size * opts.lineHeight;
  const maxLines = Math.floor((innerHeight - size) / lineHeight) + 1;
  const measure = (s: string) => measureText(s, size);

  if (maxLines < 1 || measure("W") > innerWidth) {
    return { lines: [], fontSize: size, lineHeight, truncated: text.length > 0 };
  }

  const lines = wrapText(text, innerWidth, measure).slice(0, maxLines);
  lines[lines.length - 1] = ellipsize(lines[lines.length - 1], innerWidth, measure);

  // A lone fragment like "T…" tells the reader nothing; show a plain box instead.
  if (lines.length === 1 && Array.from(lines[0]).length < MIN_VISIBLE_CHARS + 1) {
    return { lines: [], fontSize: size, lineHeight, truncated: true };
  }

  return { lines, fontSize: size, lineHeight, truncated: true };
}

/**
 * Generate an SVG placeholder of exactly `width` × `height` px that displays
 * `altText` wrapped, centred and scaled to fit, in the plain or ASCII style.
 */
export function generateAltSVG(
  width: number,
  height: number,
  altText: string,
  options: AltSVGOptions = {}
): string {
  assertDimension("width", width);
  assertDimension("height", height);

  const opts: Required<AltSVGOptions> = { ...DEFAULTS, ...options };
  const text = normalizeAltText(altText) || normalizeAltText(opts.fallbackText);

  if (opts.style === "ascii") {
    const ascii = asciiLayoutFor(width, height, text, options);
    // Too small for a readable grid: fall back to the plain style.
    if (ascii) {
      const label = escapeXML(text);
      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">`,
        `<title>${label}</title>`,
        `<rect width="100%" height="100%" fill="${escapeXML(opts.background)}"/>`,
        renderAsciiBody(ascii, width, height, {
          text: opts.textColor,
          frame: options.borderColor === undefined ? ASCII_FRAME_COLOR : options.borderColor,
          fontFamily: options.fontFamily ?? ASCII_FONT_FAMILY,
        }),
        `</svg>`,
      ].join("");
    }
  }

  const padding = Math.max(0, Math.min(opts.padding, width * 0.1, height * 0.1));
  const layout = layoutText(text, width - 2 * padding, height - 2 * padding, opts);

  const blockHeight =
    layout.lines.length > 0 ? (layout.lines.length - 1) * layout.lineHeight + layout.fontSize : 0;
  const top = (height - blockHeight) / 2;
  // Baseline of the first line: cap height of sans-serif fonts is ~0.72em.
  const firstBaseline = top + layout.fontSize * 0.86;

  const tspans = layout.lines
    .map(
      (line, i) =>
        `<tspan x="${round(width / 2)}" y="${round(firstBaseline + i * layout.lineHeight)}">${escapeXML(line)}</tspan>`
    )
    .join("");

  const label = escapeXML(text);
  const border =
    opts.borderColor != null
      ? `<rect x="0.5" y="0.5" width="${round(width - 1)}" height="${round(height - 1)}" fill="none" stroke="${escapeXML(opts.borderColor)}"/>`
      : "";

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">`,
    `<title>${label}</title>`,
    `<rect width="100%" height="100%" fill="${escapeXML(opts.background)}"/>`,
    border,
    tspans &&
      `<text text-anchor="middle" font-family="${escapeXML(opts.fontFamily)}" font-size="${layout.fontSize}" fill="${escapeXML(opts.textColor)}">${tspans}</text>`,
    `</svg>`,
  ];

  return parts.filter(Boolean).join("");
}

function asciiLayoutFor(width: number, height: number, text: string, options: AltSVGOptions) {
  return layoutAscii(width, height, text, {
    fontSize: options.fontSize ?? ASCII_FONT_SIZE,
    minFontSize: options.minFontSize,
    label: options.label,
    showSize: options.showSize,
  });
}

/**
 * The ASCII-style placeholder as plain text, for terminals, READMEs, emails or
 * print. The grid matches what `generateAltSVG` draws with `style: "ascii"` at
 * the same pixel size. Returns an empty string when the box is too small.
 */
export function generateAltASCII(
  width: number,
  height: number,
  altText: string,
  options: AltSVGOptions = {}
): string {
  assertDimension("width", width);
  assertDimension("height", height);
  const text = normalizeAltText(altText) || normalizeAltText(options.fallbackText ?? DEFAULTS.fallbackText);
  const layout = asciiLayoutFor(width, height, text, options);
  return layout ? layout.lines.join("\n") : "";
}

/**
 * Encode an SVG string as a `data:` URI suitable for an `<img src>`.
 * URL-encoding (rather than base64) keeps the result compact and readable.
 */
export function svgToDataURI(svg: string): string {
  return (
    "data:image/svg+xml," +
    encodeURIComponent(svg)
      // These are safe inside a double-quoted attribute and shrink the output.
      .replace(/%20/g, " ")
      .replace(/%3D/g, "=")
      .replace(/%3A/g, ":")
      .replace(/%2F/g, "/")
      .replace(/%2C/g, ",")
      .replace(/%3B/g, ";")
  );
}

/** Convenience: `generateAltSVG` followed by `svgToDataURI`. */
export function generateAltSVGDataURI(
  width: number,
  height: number,
  altText: string,
  options?: AltSVGOptions
): string {
  return svgToDataURI(generateAltSVG(width, height, altText, options));
}
