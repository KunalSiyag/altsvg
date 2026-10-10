import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  generateAltSVG,
  generateAltSVGDataURI,
  svgToDataURI,
  layoutText,
  wrapText,
  ellipsize,
  measureText,
  escapeXML,
} from "../src";

const measure14 = (s: string) => measureText(s, 14);

function tspanTexts(svg: string): string[] {
  return Array.from(svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g), (m) => m[1]);
}

function tspanYs(svg: string): number[] {
  return Array.from(svg.matchAll(/<tspan[^>]*\sy="([\d.]+)"/g), (m) => Number(m[1]));
}

describe("escapeXML", () => {
  test("escapes the five XML special characters", () => {
    assert.equal(escapeXML(`<a href="x">Tom & Jerry's</a>`), "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;");
  });

  test("removes characters that are illegal in XML", () => {
    assert.equal(escapeXML("a\u0000b\u0007c￿d\uD800e"), "abcde");
  });

  test("keeps valid surrogate pairs", () => {
    assert.equal(escapeXML("🦊"), "🦊");
  });
});

describe("measureText", () => {
  test("narrow letters measure less than wide ones", () => {
    assert.ok(measureText("iiii", 14) < measureText("WWWW", 14));
  });

  test("scales linearly with font size", () => {
    assert.ok(Math.abs(measureText("Hello", 28) - 2 * measureText("Hello", 14)) < 1e-9);
  });

  test("CJK characters are full width", () => {
    assert.ok(measureText("漢字", 10) >= 20);
  });

  test("combining marks add no width", () => {
    assert.equal(measureText("é", 14), measureText("e", 14));
  });
});

describe("wrapText", () => {
  test("never produces lines wider than the limit", () => {
    const text = "Albert Einstein receiving the Nobel Prize in Physics, 1921";
    const lines = wrapText(text, 150, measure14);
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(measure14(line) <= 150, line);
    assert.equal(lines.join(" "), text);
  });

  test("does not emit an empty first line for a long first word", () => {
    const lines = wrapText("Supercalifragilisticexpialidocious is long", 60, measure14);
    assert.ok(lines.every((l) => l.length > 0));
    for (const line of lines) assert.ok(measure14(line) <= 60, line);
    assert.equal(lines.join("").replace(/ /g, ""), "Supercalifragilisticexpialidociousislong");
  });

  test("breaks text without spaces", () => {
    const lines = wrapText("日本語のテキストは単語の間にスペースがありません", 100, measure14);
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(measure14(line) <= 100);
  });

  test("does not split grapheme clusters", () => {
    const lines = wrapText("👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦", 20, measure14);
    for (const line of lines) assert.ok(line.startsWith("👨"), JSON.stringify(line));
  });

  test("handles empty and whitespace-only input", () => {
    assert.deepEqual(wrapText("", 100, measure14), []);
    assert.deepEqual(wrapText("   \n\t ", 100, measure14), []);
  });
});

describe("ellipsize", () => {
  test("result fits and ends with an ellipsis", () => {
    const out = ellipsize("The quick brown fox jumps over the lazy dog", 120, measure14);
    assert.ok(out.endsWith("…"));
    assert.ok(measure14(out) <= 120);
  });
});

describe("layoutText", () => {
  const opts = { fontSize: 14, minFontSize: 9, lineHeight: 1.3 };

  test("uses the preferred size when the text fits", () => {
    const layout = layoutText("Short caption", 300, 200, opts);
    assert.equal(layout.fontSize, 14);
    assert.equal(layout.truncated, false);
    assert.deepEqual(layout.lines, ["Short caption"]);
  });

  test("shrinks the font before truncating", () => {
    const text = "A fairly long description of a photograph that needs several lines";
    const layout = layoutText(text, 120, 60, opts);
    assert.ok(layout.fontSize < 14);
    assert.ok(layout.fontSize >= 9);
  });

  test("truncates with an ellipsis when even the minimum size overflows", () => {
    const text = "word ".repeat(200);
    const layout = layoutText(text, 100, 40, opts);
    assert.equal(layout.fontSize, 9);
    assert.equal(layout.truncated, true);
    assert.ok(layout.lines[layout.lines.length - 1].endsWith("…"));
    const blockHeight = (layout.lines.length - 1) * layout.lineHeight + layout.fontSize;
    assert.ok(blockHeight <= 40);
  });

  test("returns no lines when the box is too small for any text", () => {
    const layout = layoutText("Icon", 4, 4, opts);
    assert.deepEqual(layout.lines, []);
  });

  test("returns no lines rather than a meaningless fragment", () => {
    const layout = layoutText("Tiny icon", 12.8, 12.8, opts);
    assert.deepEqual(layout.lines, []);
  });

  test("short text that fits a small box is still shown", () => {
    assert.deepEqual(layoutText("OK", 30, 14, opts).lines, ["OK"]);
  });
});

describe("generateAltSVG", () => {
  const alt = "Albert Einstein receiving the Nobel Prize in Physics, 1921";

  test("produces an SVG of the requested size with a viewBox", () => {
    const svg = generateAltSVG(400, 250, alt);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="400" height="250" viewBox="0 0 400 250"/);
    assert.match(svg, /<\/svg>$/);
  });

  test("contains the full alt text across its lines", () => {
    const svg = generateAltSVG(200, 150, alt);
    assert.equal(tspanTexts(svg).join(" "), alt);
  });

  test("is accessible", () => {
    const svg = generateAltSVG(200, 150, alt);
    assert.match(svg, /role="img"/);
    assert.match(svg, new RegExp(`aria-label="${alt}"`));
    assert.match(svg, new RegExp(`<title>${alt}</title>`));
  });

  test("escapes markup in alt text exactly once", () => {
    const svg = generateAltSVG(300, 100, `<script>alert("x")</script> & more`);
    assert.ok(!svg.includes("<script>"));
    assert.ok(svg.includes("&lt;script&gt;"));
    assert.ok(!svg.includes("&amp;lt;"));
  });

  test("wraps on the raw text, not the escaped text", () => {
    // 15 ampersands escape to 75 characters but render as 15 narrow glyphs.
    const svg = generateAltSVG(300, 100, "& & & & & & & & & & & & & & &");
    assert.equal(tspanTexts(svg).length, 1);
  });

  test("text is vertically centred and stays inside the image", () => {
    for (const [w, h] of [[400, 250], [120, 80], [60, 300], [300, 30]] as const) {
      const svg = generateAltSVG(w, h, alt);
      const fontSize = Number(/font-size="([\d.]+)"/.exec(svg)![1]);
      const ys = tspanYs(svg);
      assert.ok(ys.length > 0, `${w}x${h} has text`);
      const top = ys[0] - fontSize * 0.86;
      const bottom = ys[ys.length - 1] + fontSize * 0.14;
      assert.ok(top >= 0 && bottom <= h, `${w}x${h}: ${top}..${bottom}`);
      assert.ok(Math.abs(top - (h - bottom)) < 1, `${w}x${h} is centred`);
    }
  });

  test("uses the fallback text when alt is empty", () => {
    assert.deepEqual(tspanTexts(generateAltSVG(300, 100, "")), ["Image unavailable"]);
    assert.deepEqual(tspanTexts(generateAltSVG(300, 100, "   ")), ["Image unavailable"]);
    assert.deepEqual(tspanTexts(generateAltSVG(300, 100, "", { fallbackText: "No image" })), ["No image"]);
  });

  test("renders a plain box for very small images", () => {
    const svg = generateAltSVG(8, 8, alt);
    assert.ok(!svg.includes("<text"));
    assert.match(svg, /<title>/);
  });

  test("honours styling options", () => {
    const svg = generateAltSVG(200, 100, "x", {
      background: "none",
      textColor: "#123456",
      borderColor: null,
      fontFamily: "serif",
      fontSize: 20,
    });
    assert.match(svg, /fill="none"/);
    assert.match(svg, /fill="#123456"/);
    assert.match(svg, /font-family="serif"/);
    assert.match(svg, /font-size="20"/);
    assert.ok(!svg.includes("stroke="));
  });

  test("rejects invalid dimensions", () => {
    assert.throws(() => generateAltSVG(0, 100, "x"), RangeError);
    assert.throws(() => generateAltSVG(100, -5, "x"), RangeError);
    assert.throws(() => generateAltSVG(NaN, 100, "x"), RangeError);
    assert.throws(() => generateAltSVG(Infinity, 100, "x"), RangeError);
  });

  test("tolerates null or undefined alt text from untyped callers", () => {
    assert.deepEqual(tspanTexts(generateAltSVG(300, 100, null as unknown as string)), ["Image unavailable"]);
    assert.deepEqual(tspanTexts(generateAltSVG(300, 100, undefined as unknown as string)), ["Image unavailable"]);
  });
});

describe("svgToDataURI", () => {
  test("round-trips through decodeURIComponent", () => {
    const svg = generateAltSVG(200, 100, `Quotes " and 'apostrophes' & #hash 100%`);
    const uri = svgToDataURI(svg);
    assert.ok(uri.startsWith("data:image/svg+xml,"));
    assert.equal(decodeURIComponent(uri.slice("data:image/svg+xml,".length)), svg);
  });

  test("is safe inside a double-quoted HTML attribute", () => {
    const uri = generateAltSVGDataURI(200, 100, `He said "hi" <b>`);
    assert.ok(!/["<>#\n]/.test(uri));
  });
});
