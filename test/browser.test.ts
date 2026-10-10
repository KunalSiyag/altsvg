import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { installAltFallback, replaceImage } from "../src";

class FakeImage {
  tagName = "IMG";
  src: string;
  alt: string;
  complete: boolean;
  naturalWidth: number;
  attrs: Record<string, string>;
  rect: { width: number; height: number };

  constructor(attrs: Record<string, string>, state: { complete?: boolean; naturalWidth?: number; rect?: { width: number; height: number } } = {}) {
    this.attrs = { ...attrs };
    this.src = attrs.src ?? "";
    this.alt = attrs.alt ?? "";
    this.complete = state.complete ?? false;
    this.naturalWidth = state.naturalWidth ?? 0;
    this.rect = state.rect ?? { width: 0, height: 0 };
  }
  getAttribute(name: string) {
    return name in this.attrs ? this.attrs[name] : null;
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  removeAttribute(name: string) {
    delete this.attrs[name];
  }
  hasAttribute(name: string) {
    return name in this.attrs;
  }
  getBoundingClientRect() {
    return this.rect;
  }
}

class FakeRoot {
  listeners: Array<(e: Event) => void> = [];
  constructor(public images: FakeImage[]) {}
  querySelectorAll() {
    return this.images;
  }
  addEventListener(_type: string, fn: (e: Event) => void) {
    this.listeners.push(fn);
  }
  removeEventListener(_type: string, fn: (e: Event) => void) {
    this.listeners = this.listeners.filter((l) => l !== fn);
  }
  fire(target: unknown) {
    for (const l of this.listeners) l({ target } as unknown as Event);
  }
}

const svgOf = (img: FakeImage) => decodeURIComponent(img.src.replace("data:image/svg+xml,", ""));

describe("replaceImage", () => {
  test("uses width/height attributes and drops srcset", () => {
    const img = new FakeImage({ src: "a.jpg", srcset: "a2.jpg 2x", width: "200", height: "100", alt: "A cat" });
    replaceImage(img);
    assert.ok(img.src.startsWith("data:image/svg+xml,"));
    assert.match(svgOf(img), /width="200" height="100"/);
    assert.match(svgOf(img), /A cat/);
    assert.equal(img.getAttribute("srcset"), null);
    assert.ok(img.hasAttribute("data-altsvg"));
  });

  test("falls back to rendered size, then defaults", () => {
    const sized = new FakeImage({ src: "a.jpg", alt: "x" }, { rect: { width: 320.4, height: 180 } });
    replaceImage(sized);
    assert.match(svgOf(sized), /width="320" height="180"/);

    const unsized = new FakeImage({ src: "a.jpg", alt: "x" });
    replaceImage(unsized, { defaultWidth: 64, defaultHeight: 48 });
    assert.match(svgOf(unsized), /width="64" height="48"/);
  });

  test("does not replace an image twice", () => {
    const img = new FakeImage({ src: "a.jpg", width: "50", height: "50", alt: "x" });
    replaceImage(img);
    const first = img.src;
    img.alt = "changed";
    replaceImage(img);
    assert.equal(img.src, first);
  });
});

describe("installAltFallback", () => {
  test("replaces already-broken images and leaves good ones alone", () => {
    const broken = new FakeImage({ src: "missing.png", width: "100", height: "80", alt: "Broken" }, { complete: true, naturalWidth: 0 });
    const loaded = new FakeImage({ src: "ok.png", width: "100", height: "80", alt: "Fine" }, { complete: true, naturalWidth: 100 });
    const pending = new FakeImage({ src: "slow.png", width: "100", height: "80", alt: "Slow" }, { complete: false });
    const noSrc = new FakeImage({ width: "100", height: "80", alt: "No src" }, { complete: true });

    installAltFallback(new FakeRoot([broken, loaded, pending, noSrc]) as unknown as Document);

    assert.ok(broken.src.startsWith("data:"));
    assert.equal(loaded.src, "ok.png");
    assert.equal(pending.src, "slow.png");
    assert.equal(noSrc.src, "");
  });

  test("replaces images that fail later, until uninstalled", () => {
    const root = new FakeRoot([]);
    const stop = installAltFallback(root as unknown as Document, { background: "none" });

    const late = new FakeImage({ src: "late.png", width: "60", height: "40", alt: "Late" });
    root.fire(late);
    assert.match(svgOf(late), /fill="none"/);

    root.fire({ tagName: "SCRIPT" }); // ignored

    stop();
    const after = new FakeImage({ src: "after.png", width: "60", height: "40", alt: "After" });
    root.fire(after);
    assert.equal(after.src, "after.png");
  });
});
