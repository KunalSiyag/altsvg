import { generateAltSVGDataURI, AltSVGOptions } from "./svg";

export interface AltFallbackOptions extends AltSVGOptions {
  /** Width used when an image has no width attribute and no layout size. Default 300. */
  defaultWidth?: number;
  /** Height used when an image has no height attribute and no layout size. Default 150. */
  defaultHeight?: number;
}

/** The subset of HTMLImageElement this module relies on. */
interface ImageLike {
  readonly tagName: string;
  alt: string;
  src: string;
  readonly complete: boolean;
  readonly naturalWidth: number;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  hasAttribute(name: string): boolean;
  getBoundingClientRect(): { width: number; height: number };
}

const MARKER = "data-altsvg";

function numericAttribute(img: ImageLike, name: string): number | null {
  const n = parseFloat(img.getAttribute(name) ?? "");
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isImage(node: unknown): node is ImageLike {
  return typeof node === "object" && node !== null && (node as ImageLike).tagName === "IMG";
}

/**
 * Replace one image's source with an alt-text placeholder of the same size.
 * Size comes from the width/height attributes, then the rendered size, then
 * the defaults. Safe to call more than once: replaced images are marked.
 */
export function replaceImage(img: ImageLike, options: AltFallbackOptions = {}): void {
  if (img.hasAttribute(MARKER)) return;

  const rect = img.getBoundingClientRect();
  const width = numericAttribute(img, "width") ?? (rect.width > 1 ? Math.round(rect.width) : options.defaultWidth ?? 300);
  const height = numericAttribute(img, "height") ?? (rect.height > 1 ? Math.round(rect.height) : options.defaultHeight ?? 150);

  img.setAttribute(MARKER, "");
  img.removeAttribute("srcset");
  img.removeAttribute("sizes");
  img.src = generateAltSVGDataURI(width, height, img.alt, options);
}

/**
 * Show an alt-text placeholder in place of every image under `root` that fails
 * to load, now or later. Returns a function that stops listening.
 *
 * Images that have already failed when this is called are replaced at once;
 * later failures are caught with a capturing `error` listener, so images added
 * to the page afterwards are covered too.
 */
export function installAltFallback(
  root: Pick<Document, "addEventListener" | "removeEventListener" | "querySelectorAll"> = document,
  options: AltFallbackOptions = {}
): () => void {
  for (const node of Array.from(root.querySelectorAll("img"))) {
    const img = node as unknown as ImageLike;
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) replaceImage(img, options);
  }

  const onError = (event: Event) => {
    if (isImage(event.target)) replaceImage(event.target, options);
  };

  root.addEventListener("error", onError, true);
  return () => root.removeEventListener("error", onError, true);
}
