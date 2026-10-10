import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { replaceImagesWithPlaceholders } from "../src";

function srcOf(tag: string): string {
  return /\ssrc="([^"]*)"/.exec(tag)![1];
}

function decodedSVG(tag: string): string {
  return decodeURIComponent(srcOf(tag).replace("data:image/svg+xml,", ""));
}

describe("replaceImagesWithPlaceholders", () => {
  test("replaces src with an SVG data URI and keeps layout attributes", () => {
    const html = `<p>Before <img src="a.jpg" srcset="a2.jpg 2x" width="220" height="147" class="thumbimage" style="float:right" alt="A red fox"> after</p>`;
    const out = replaceImagesWithPlaceholders(html);

    assert.ok(out.startsWith("<p>Before <img "));
    assert.ok(out.endsWith("> after</p>"));
    assert.ok(!out.includes("a.jpg"));
    assert.ok(!out.includes("srcset"));
    assert.match(out, /width="220"/);
    assert.match(out, /height="147"/);
    assert.match(out, /style="float:right"/);
    assert.match(out, /alt="A red fox"/);
    assert.match(out, /class="thumbimage altsvg-placeholder"/);

    const svg = decodedSVG(out);
    assert.match(svg, /width="220" height="147"/);
    assert.match(svg, /A red fox/);
  });

  test("decodes entities in alt before rendering and re-escapes them", () => {
    const out = replaceImagesWithPlaceholders(`<img src="x.png" width="200" height="100" alt="Tom &amp; Jerry &quot;cartoon&quot; &#169;">`);
    assert.match(out, /alt="Tom &amp; Jerry &quot;cartoon&quot; ©"/);
    assert.match(decodedSVG(out), /Tom &amp; Jerry &quot;cartoon&quot; ©/);
  });

  test("handles single-quoted, unquoted and px values, and > inside attributes", () => {
    const out = replaceImagesWithPlaceholders(`<img width=100 height='50px' alt="a > b" data-x="1"/>`);
    assert.match(out, /^<img src="data:image\/svg\+xml,[^"]+" width="100" height="50px" alt="a > b" data-x="1" class="altsvg-placeholder" \/>$/);
    assert.match(decodedSVG(out), /width="100" height="50"/);
  });

  test("leaves images without numeric dimensions untouched", () => {
    const html = `<img src="a.png" alt="no size"><img src="b.png" width="50%" height="20" alt="relative">`;
    assert.equal(replaceImagesWithPlaceholders(html), html);
  });

  test("respects the filter and className options", () => {
    const html = `<img src="a.png" width="20" height="20" alt="icon"><img src="b.png" width="300" height="200" alt="photo">`;
    const out = replaceImagesWithPlaceholders(html, {
      filter: (attrs) => Number(attrs.width) >= 50,
      className: "",
    });
    assert.ok(out.includes(`<img src="a.png" width="20" height="20" alt="icon">`));
    assert.ok(!out.includes("b.png"));
    assert.ok(!out.includes("altsvg-placeholder"));
  });

  test("passes svg options through", () => {
    const out = replaceImagesWithPlaceholders(`<img src="a.png" width="100" height="100" alt="x">`, {
      svg: { background: "none", borderColor: null },
    });
    const svg = decodedSVG(out);
    assert.match(svg, /fill="none"/);
    assert.ok(!svg.includes("stroke="));
  });

  test("does not touch other tags or text that merely mention img", () => {
    const html = `<p>An <imgfoo> tag and the word <code>&lt;img&gt;</code></p>`;
    assert.equal(replaceImagesWithPlaceholders(html), html);
  });
});
