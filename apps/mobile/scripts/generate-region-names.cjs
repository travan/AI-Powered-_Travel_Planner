const fs = require("node:fs");
const path = require("node:path");

// Use the shared ISO region list and Node's ICU locale data for reproducibility.
const source = fs.readFileSync(path.join(__dirname, "../../../packages/types/src/country-reference.ts"), "utf8");
const match = source.match(/const countryCodes = new Set\("([A-Z ]+)"\.split/);
if (!match) throw new Error("Could not locate the ISO region list");
const codes = match[1].split(" ");
const names = {};
for (const locale of ["en", "vi"]) {
  const formatter = new Intl.DisplayNames(locale, { type: "region", fallback: "none" });
  names[locale] = Object.fromEntries(codes.map(code => [code, formatter.of(code) ?? code]));
}
const output = `// Generated from Node ICU ${process.versions.icu}. Run scripts/generate-region-names.cjs.\nexport const regionNames: Record<string, Record<string, string>> = ${JSON.stringify(names, null, 2)};\n`;
fs.writeFileSync(path.join(__dirname, "../lib/region-names.ts"), output);
console.log("Generated mobile region names");
