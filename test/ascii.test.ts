import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { generateAltASCII, generateAltSVG, layoutAscii, measureCells, replaceImagesWithPlaceholders } from "../src";

const alt = "Mountains at sunrise over a still lake";

describe("generateAltASCII", () => {
  test("draws a closed frame with the label, size and centred text", () => {
    const out = generateAltASCII(400, 250, alt);
    const lines = out.split("\n");
    const width = measureCells(lines[0]);

    for (const line of lines) assert.equal(measureCells(line), width, JSON.stringify(line));
    assert.ok(lines[0].startsWith("+-[ alt ]-"));
    assert.ok(lines[0].endsWith("-+"));
    assert.ok(lines[lines.length - 1].endsWith(" 400x250 --+"));
    for (const line of lines.slice(1, -1)) {
      assert.ok(line.startsWith("|") && line.endsWith("|"), line);
    }

    const textRow = lines.find((l) => l.includes(alt))!;
    const left = textRow.indexOf(alt) - 1;
    const right = width - 1 - (textRow.indexOf(alt) + alt.length);
    assert.ok(Math.abs(left - right) <= 1, "text is centred");
  });

  test("honours label and showSize", () => {
    const out = generateAltASCII(300, 100, "A red fox", { label: "fox.jpg", showSize: false });
    assert.ok(out.startsWith("+-[ fox.jpg ]-"));
    assert.ok(!out.includes("300x100"));
    const bare = generateAltASCII(300, 100, "A red fox", { label: null });
    assert.ok(bare.startsWith("+---"));
  });

  test("keeps every line inside the frame for long text and truncates when needed", () => {
    const long = "Diagram of the water cycle: evaporation from the ocean, condensation into clouds, rain over the mountains and rivers flowing back to the sea";
    const lines = generateAltASCII(160, 60, long).split("\n");
    const width = measureCells(lines[0]);
    for (const line of lines) assert.equal(measureCells(line), width);
    assert.ok(lines.some((l) => l.includes("…")));
  });

  test("gives wide characters two cells", () => {
    const lines = generateAltASCII(220, 90, "東京タワーと夜景、港区芝公園から撮影").split("\n");
    const width = measureCells(lines[0]);
    for (const line of lines) assert.equal(measureCells(line), width, line);
  });

  test("returns an empty string when the box is too small", () => {
    assert.equal(generateAltASCII(30, 20, "tiny"), "");
  });

  test("uses the fallback text for empty alt", () => {
    assert.ok(generateAltASCII(300, 100, "").includes("Image unavailable"));
  });
});

describe("layoutAscii", () => {
  test("shrinks the font before truncating", () => {
    const text = "A fairly long description of a photograph that needs several lines to fit";
    const layout = layoutAscii(200, 70, text, { fontSize: 12, minFontSize: 9 })!;
    assert.ok(layout.fontSize < 12);
    assert.equal(layout.truncated, false);
  });
});

describe("generateAltSVG with style: ascii", () => {
  test("renders the frame and the alt text in monospace", () => {
    const svg = generateAltSVG(400, 250, alt, { style: "ascii" });
    assert.match(svg, /^<svg [^>]*width="400" height="250"/);
    assert.match(svg, /monospace/);
    assert.match(svg, /\+-\[ alt \]-/);
    assert.match(svg, new RegExp(`>${alt}<`));
    assert.match(svg, /role="img"/);
    assert.match(svg, new RegExp(`<title>${alt}</title>`));
  });

  test("pins multi-character runs with textLength", () => {
    const svg = generateAltSVG(400, 250, alt, { style: "ascii" });
    const runs = Array.from(svg.matchAll(/<text x="[\d.]+" y="[\d.]+"( textLength="[\d.]+")?[^>]*>([^<]*)<\/text>/g));
    assert.ok(runs.length > 10);
    for (const [, fit, text] of runs) {
      if (text.length > 1) assert.ok(fit, `run ${JSON.stringify(text)} has textLength`);
    }
  });

  test("escapes markup and keeps runs within the box", () => {
    const svg = generateAltSVG(300, 120, "<b>Tom & Jerry</b>", { style: "ascii" });
    assert.ok(!svg.includes("<b>"));
    assert.ok(svg.includes("&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;"));
    for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"(?: textLength="([\d.]+)")?/g)) {
      const x = Number(m[1]), y = Number(m[2]), len = Number(m[3] ?? 0);
      assert.ok(x >= 0 && x + len <= 300 + 0.01, `x ${x}+${len}`);
      assert.ok(y > 0 && y <= 120, `y ${y}`);
    }
  });

  test("borderColor: null hides the frame but keeps the text", () => {
    const svg = generateAltSVG(300, 120, "A red fox", { style: "ascii", borderColor: null });
    assert.ok(!svg.includes("+-"));
    assert.match(svg, />A red fox</);
  });

  test("falls back to the plain style when the box is too small for a grid", () => {
    const svg = generateAltSVG(40, 24, "Icon", { style: "ascii" });
    assert.ok(!svg.includes("monospace"));
  });

  test("flows through the HTML rewriter", () => {
    const out = replaceImagesWithPlaceholders(`<img src="a.jpg" width="300" height="120" alt="A red fox">`, { svg: { style: "ascii" } });
    assert.match(decodeURIComponent(out), /monospace/);
  });
});
