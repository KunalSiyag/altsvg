import { generateAltSVGDataURI, AltSVGOptions } from "./svg";

export interface ReplaceImagesOptions {
  /** Options passed through to `generateAltSVG` for every placeholder. */
  svg?: AltSVGOptions;
  /**
   * Decide whether an image should be replaced. Receives the parsed (decoded)
   * attributes. By default every `<img>` with numeric width and height is replaced.
   */
  filter?: (attrs: Record<string, string>) => boolean;
  /** Class added to replaced images so they can be styled. Default "altsvg-placeholder"; "" to disable. */
  className?: string;
}

// An <img> tag, allowing ">" inside quoted attribute values.
const IMG_TAG = /<img\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gi;
const ATTRIBUTE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

// Attributes that would load the original image or override our `src`.
const DROPPED_ATTRIBUTES = new Set(["src", "srcset", "sizes", "data-src", "data-srcset"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, ref: string) => {
    if (ref[0] === "#") {
      const cp = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    }
    return NAMED_ENTITIES[ref.toLowerCase()] ?? match;
  });
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function parseAttributes(source: string): Array<[string, string]> {
  const attrs: Array<[string, string]> = [];
  for (const m of source.matchAll(ATTRIBUTE)) {
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    attrs.push([m[1].toLowerCase(), decodeEntities(value)]);
  }
  return attrs;
}

function parseDimension(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/i.exec(value);
  if (!match) return null;
  const n = parseFloat(match[1]);
  return n > 0 ? n : null;
}

/**
 * Rewrite every `<img>` in an HTML string so it shows an SVG placeholder with
 * its alt text instead of the original picture. The tag keeps its width,
 * height, class, style and alt attributes, so existing CSS and layout rules
 * still apply. Images without numeric width and height are left untouched,
 * since there is no reliable size to reserve for them.
 */
export function replaceImagesWithPlaceholders(html: string, options: ReplaceImagesOptions = {}): string {
  const className = options.className ?? "altsvg-placeholder";

  return html.replace(IMG_TAG, (tag, attrSource: string, selfClosing: string) => {
    const attrs = parseAttributes(attrSource);
    const lookup = Object.fromEntries(attrs);

    const width = parseDimension(lookup.width);
    const height = parseDimension(lookup.height);
    if (width === null || height === null) return tag;
    if (options.filter && !options.filter(lookup)) return tag;

    const src = generateAltSVGDataURI(width, height, lookup.alt ?? "", options.svg);

    const kept = attrs.filter(([name]) => !DROPPED_ATTRIBUTES.has(name));
    if (className) {
      const existing = kept.find(([name]) => name === "class");
      if (existing) {
        if (!existing[1].split(/\s+/).includes(className)) existing[1] = `${existing[1]} ${className}`.trim();
      } else {
        kept.push(["class", className]);
      }
    }

    const serialized = [["src", src] as [string, string], ...kept]
      .map(([name, value]) => `${name}="${escapeAttribute(value)}"`)
      .join(" ");

    return `<img ${serialized}${selfClosing ? " /" : ""}>`;
  });
}
