import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";

const auditedFiles = [
  "src/components/admin/SiteTextsManagerView.tsx",
  "src/components/admin/HybridOperationsView.tsx",
  "src/components/admin/cms/WpGutenbergEditor.tsx",
  "src/components/admin/SupportCenterView.tsx",
  "src/components/admin/WatchlistHunterView.tsx",
  "src/components/admin/MarketplaceAndSocialSettings.tsx",
  "src/components/admin/cms/WpAppearancePanel.tsx",
  "src/components/admin/WpSectionCodeStudio.tsx",
  "src/components/admin/PronunciationDictionaryTab.tsx",
  "src/components/admin/VisualCmsStudio.tsx",
  "src/components/admin/EditorialRbacTab.tsx",
  "src/components/storefront/CartAndCheckoutModal.tsx",
];

const tagName = (tag: ts.JsxTagNameExpression): string => tag.getText();

function getAttribute(attributes: ts.JsxAttributes, name: string): ts.JsxAttribute | undefined {
  return attributes.properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name
  );
}

function attributeValue(attribute?: ts.JsxAttribute): string | null {
  if (!attribute?.initializer) return null;
  if (ts.isStringLiteral(attribute.initializer)) return attribute.initializer.text;
  if (ts.isJsxExpression(attribute.initializer) && attribute.initializer.expression) {
    return attribute.initializer.expression.getText();
  }
  return null;
}

function isInsideLabel(node: ts.Node): boolean {
  let parent: ts.Node | undefined = node.parent;
  while (parent) {
    if (ts.isJsxElement(parent) && tagName(parent.openingElement.tagName).toLowerCase() === "label") {
      return true;
    }
    parent = parent.parent;
  }
  return false;
}

function hasExplicitLabel(sourceFile: ts.SourceFile, idValue: string | null): boolean {
  if (!idValue) return false;
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isJsxElement(node) && tagName(node.openingElement.tagName).toLowerCase() === "label") {
      const htmlFor = getAttribute(node.openingElement.attributes, "htmlFor");
      if (attributeValue(htmlFor) === idValue) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

const failures: string[] = [];
let checked = 0;
let ariaNamed = 0;
let explicitlyLabelled = 0;
let implicitlyLabelled = 0;

for (const filePath of auditedFiles) {
  const source = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

  const visit = (node: ts.Node) => {
    const openingElement = ts.isJsxSelfClosingElement(node)
      ? node
      : ts.isJsxElement(node)
        ? node.openingElement
        : null;
    const controlTag = openingElement ? tagName(openingElement.tagName).toLowerCase() : "";

    if (openingElement && ["input", "select", "textarea"].includes(controlTag)) {
      const attributes = openingElement.attributes;
      const type = attributeValue(getAttribute(attributes, "type"))?.toLowerCase() || "";
      const className = attributeValue(getAttribute(attributes, "className")) || "";

      // Hidden file inputs are activated by a visible, named upload button.
      if (type === "hidden" || (type === "file" && /\bhidden\b/.test(className))) {
        ts.forEachChild(node, visit);
        return;
      }
      if (["button", "submit", "reset", "image"].includes(type)) {
        ts.forEachChild(node, visit);
        return;
      }

      checked += 1;
      const ariaName =
        attributeValue(getAttribute(attributes, "aria-label")) ||
        attributeValue(getAttribute(attributes, "aria-labelledby"));
      const idValue = attributeValue(getAttribute(attributes, "id"));
      const wrapped = isInsideLabel(node);
      const linked = hasExplicitLabel(sourceFile, idValue);

      if (ariaName) ariaNamed += 1;
      else if (wrapped) implicitlyLabelled += 1;
      else if (linked) explicitlyLabelled += 1;
      else {
        const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        failures.push(`${filePath}:${pos.line + 1} <${tagName(openingElement.tagName)}> has no accessible name`);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
}

assert.ok(checked > 0, "No form controls were scanned.");
assert.deepEqual(failures, [], `Unnamed form controls found:\n${failures.join("\n")}`);
console.log(
  `Accessible form names passed: ${checked} controls ` +
  `(${ariaNamed} aria-named, ${explicitlyLabelled} explicitly labelled, ${implicitlyLabelled} wrapped in label).`
);
