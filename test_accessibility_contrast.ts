import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("src/index.css", "utf8");

function extractBlock(start: string, end: string): string {
  const startIndex = css.indexOf(start);
  const endIndex = css.indexOf(end, startIndex + start.length);
  assert.notEqual(startIndex, -1, `CSS block not found: ${start}`);
  assert.notEqual(endIndex, -1, `CSS block terminator not found: ${end}`);
  return css.slice(startIndex, endIndex);
}

function token(block: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`--${escaped}:\\s*(#[0-9a-fA-F]{6})\\s*(?:!important)?;`));
  assert.ok(match, `Missing or non-hex CSS token --${name}`);
  return match[1].toUpperCase();
}

function relativeLuminance(hex: string): number {
  const values = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = values.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)]
    .sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const themes = [
  {
    name: "forest-light",
    css: extractBlock(':root[data-theme="forest-light"]', "/* Theme 2:"),
  },
  {
    name: "forest-dark",
    css: extractBlock(':root[data-theme="forest-dark"]', "/* Gordiyeh Customized"),
  },
  {
    name: "high-contrast",
    css: extractBlock('html[data-a11y-contrast="high"] {', "\n}\n"),
  },
];

for (const theme of themes) {
  const bgTokens = ["bg-main", "bg-card", "bg-surface"];
  const textTokens = ["text-main", "text-secondary", "text-muted", "accent-text"];

  for (const foregroundName of textTokens) {
    const foreground = token(theme.css, foregroundName);
    for (const backgroundName of bgTokens) {
      const background = token(theme.css, backgroundName);
      const ratio = contrastRatio(foreground, background);
      assert.ok(
        ratio >= 4.5,
        `${theme.name}: --${foregroundName} on --${backgroundName} is ${ratio.toFixed(2)}:1 (requires 4.5:1)`
      );
    }
  }

  const primaryContrast = contrastRatio(
    token(theme.css, "accent-on-primary"),
    token(theme.css, "accent-primary")
  );
  const secondaryContrast = contrastRatio(
    token(theme.css, "accent-on-secondary"),
    token(theme.css, "accent-secondary")
  );
  assert.ok(primaryContrast >= 4.5, `${theme.name}: primary button text is ${primaryContrast.toFixed(2)}:1`);
  assert.ok(secondaryContrast >= 4.5, `${theme.name}: secondary button text is ${secondaryContrast.toFixed(2)}:1`);

  const focusText = token(theme.css, "accent-text");
  for (const backgroundName of bgTokens) {
    const ratio = contrastRatio(focusText, token(theme.css, backgroundName));
    assert.ok(ratio >= 3, `${theme.name}: focus indicator on --${backgroundName} is ${ratio.toFixed(2)}:1 (requires 3:1)`);
  }

  console.log(`${theme.name}: contrast tokens passed.`);
}

assert.match(css, /::placeholder\s*\{[^}]*opacity:\s*1;/s);
assert.match(css, /--accent-on-primary/);
assert.match(css, /--accent-on-secondary/);
console.log("Accessibility contrast checks passed for all three contrast profiles.");

assert.match(css, /\.admin-workspace \\[class~="text-\\[10px\\]"\\]/);
assert.match(css, /\.admin-workspace \\[class~="text-\\[11px\\]"\\]/);
assert.match(css, /\.admin-workspace \.text-xs \\{/);
