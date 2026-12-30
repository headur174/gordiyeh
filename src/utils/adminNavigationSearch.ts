export interface AdminNavigationSearchItem {
  id: string;
  label: string;
  category?: string;
  keywords?: string[];
}

function toAsciiDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
  });
}

export function normalizeAdminSearchText(value: unknown): string {
  return toAsciiDigits(String(value ?? ""))
    .normalize("NFKC")
    .toLocaleLowerCase("fa-IR")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200e\u200f\u202a-\u202e]/g, " ")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function filterAdminNavigationItems<T extends AdminNavigationSearchItem>(
  items: readonly T[],
  query: string,
  limit = 14
): T[] {
  const normalizedQuery = normalizeAdminSearchText(query);
  if (!normalizedQuery) return items.slice(0, limit);

  const tokens = normalizedQuery.split(" ").filter(Boolean);
  return items
    .map((item, index) => {
      const label = normalizeAdminSearchText(item.label);
      const searchable = normalizeAdminSearchText([
        item.label,
        item.id,
        item.category,
        ...(item.keywords || []),
      ].join(" "));
      if (!tokens.every((token) => searchable.includes(token))) return null;

      let score = 0;
      if (label === normalizedQuery) score += 1000;
      if (label.startsWith(normalizedQuery)) score += 500;
      if (label.includes(normalizedQuery)) score += 250;
      for (const token of tokens) {
        if (label.startsWith(token)) score += 40;
        else if (label.includes(token)) score += 20;
        else score += 5;
      }
      return { item, index, score };
    })
    .filter((entry): entry is { item: T; index: number; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.item);
}
