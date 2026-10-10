export {
  generateAltSVG,
  generateAltSVGDataURI,
  generateAltASCII,
  svgToDataURI,
  layoutText,
  normalizeAltText,
} from "./svg";
export type { AltSVGOptions, TextLayout } from "./svg";
export { replaceImagesWithPlaceholders } from "./html";
export type { ReplaceImagesOptions } from "./html";
export { wrapText, ellipsize } from "./wrapText";
export { measureText, charWidth, measureCells } from "./measure";
export { layoutAscii } from "./ascii";
export type { AsciiLayout, AsciiOptions } from "./ascii";
export { escapeXML } from "./escape";
export { installAltFallback, replaceImage } from "./browser";
export type { AltFallbackOptions } from "./browser";
