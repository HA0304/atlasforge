/**
 * Translates validator/import messages (internal paths and phrases) into plain language.
 * Unknown messages pass through unchanged; the raw text is always kept as `detail`.
 */
export interface HumanError { summary: string; detail: string; featureId?: string }

const rules: { test: RegExp; summary: string | ((m: RegExpMatchArray) => string) }[] = [
  { test: /unsupported geometry; beta requires Polygon/i, summary: 'This file contains geometry other than polygons (for example lines or points). The beta imports Polygon features only.' },
  { test: /expected valid polygon rings with holes inside the outer boundary and no intersections/i, summary: 'That polygon is not valid: its edges cross each other, a hole lies outside it, or it has too few distinct vertices. Adjust the outline and try again.' },
  { test: /is not valid JSON|Unexpected token|JSON\.parse/i, summary: 'The file is not valid JSON.' },
  { test: /exceeds 4 MiB/i, summary: 'The file is larger than the 4 MiB import limit.' },
  { test: /locked or hidden layer/i, summary: 'That feature is on a locked or hidden layer. Unlock or show the layer in Layers, then retry.' },
  { test: /visible unlocked layer/i, summary: 'New features need a visible, unlocked layer. Show or unlock a layer in Layers.' },
];

export function humanizeError(message: string): HumanError {
  for (const rule of rules) {
    const match = message.match(rule.test);
    if (match) return { summary: typeof rule.summary === 'string' ? rule.summary : rule.summary(match), detail: message };
  }
  return { summary: message, detail: message };
}
