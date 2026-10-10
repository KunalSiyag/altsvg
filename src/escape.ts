// Characters that are not allowed anywhere in an XML 1.0 document, including
// unpaired surrogates. Leaving them in would make the whole SVG fail to parse.
const INVALID_XML_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function stripInvalidXMLChars(str: string): string {
  return str.replace(INVALID_XML_CHARS, "");
}

export function escapeXML(str: string): string {
  return stripInvalidXMLChars(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
