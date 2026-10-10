#!/usr/bin/env node
import fs from "fs";
import { parseArgs } from "util";
import { generateAltSVG, generateAltASCII, svgToDataURI, AltSVGOptions } from "./svg";
import { replaceImagesWithPlaceholders } from "./html";

const USAGE = `Usage:
  altsvg <width> <height> <alt text> [options]   Generate one SVG placeholder
  altsvg --html <file|-> [options]               Replace <img> tags in an HTML file

Options:
  -o, --out <file>         Write to a file instead of stdout
      --data-uri           Print a data: URI instead of raw SVG
      --ascii              Printed, terminal-style placeholder: a +--[ alt ]--+ frame in monospace
      --text               Print the ASCII placeholder as plain text instead of SVG
      --label <text>       ASCII style: tag in the top border (default "alt")
      --no-label           ASCII style: no tag in the top border
      --no-size            ASCII style: leave the pixel size out of the bottom border
      --font-size <px>     Preferred font size (default 14)
      --min-font-size <px> Smallest font size before truncating (default 9)
      --padding <px>       Inner padding (default 8)
      --background <color> Background fill, or "none" (default #f8f9fa)
      --text-color <color> Text color (default #54595d)
      --border <color>     Border color (default #c8ccd1)
      --no-border          Draw no border
  -h, --help               Show this help`;

function fail(message: string): never {
  process.stderr.write(`altsvg: ${message}\n\n${USAGE}\n`);
  process.exit(1);
}

function toNumber(name: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) fail(`${name} must be a positive number`);
  return n;
}

function main(argv: string[]): void {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        out: { type: "string", short: "o" },
        html: { type: "string" },
        "data-uri": { type: "boolean" },
        "font-size": { type: "string" },
        "min-font-size": { type: "string" },
        padding: { type: "string" },
        background: { type: "string" },
        "text-color": { type: "string" },
        border: { type: "string" },
        "no-border": { type: "boolean" },
        ascii: { type: "boolean" },
        text: { type: "boolean" },
        label: { type: "string" },
        "no-label": { type: "boolean" },
        "no-size": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (err) {
    fail((err as Error).message);
  }

  const { values, positionals } = parsed;
  if (values.help) {
    process.stdout.write(USAGE + "\n");
    return;
  }

  const svgOptions: AltSVGOptions = {
    fontSize: toNumber("--font-size", values["font-size"]),
    minFontSize: toNumber("--min-font-size", values["min-font-size"]),
    padding: values.padding === undefined ? undefined : Number(values.padding),
    background: values.background,
    textColor: values["text-color"],
    borderColor: values["no-border"] ? null : values.border,
    style: values.ascii || values.text ? "ascii" : undefined,
    label: values["no-label"] ? null : values.label,
    showSize: values["no-size"] ? false : undefined,
  };
  // Drop unset keys so library defaults apply.
  for (const key of Object.keys(svgOptions) as Array<keyof AltSVGOptions>) {
    if (svgOptions[key] === undefined) delete svgOptions[key];
  }

  let output: string;

  if (values.html !== undefined) {
    if (positionals.length) fail("unexpected arguments with --html");
    const input = fs.readFileSync(values.html === "-" ? 0 : values.html, "utf8");
    output = replaceImagesWithPlaceholders(input, { svg: svgOptions });
  } else {
    if (positionals.length < 3) fail("expected <width> <height> <alt text>");
    const [w, h, ...rest] = positionals;
    const width = toNumber("width", w)!;
    const height = toNumber("height", h)!;
    if (values.text) {
      output = generateAltASCII(width, height, rest.join(" "), svgOptions);
      if (!output) fail(`${width}x${height} is too small for an ASCII placeholder`);
    } else {
      const svg = generateAltSVG(width, height, rest.join(" "), svgOptions);
      output = values["data-uri"] ? svgToDataURI(svg) : svg;
    }
  }

  if (values.out) {
    fs.writeFileSync(values.out, output.endsWith("\n") ? output : output + "\n");
  } else {
    process.stdout.write(output.endsWith("\n") ? output : output + "\n");
  }
}

main(process.argv.slice(2));
