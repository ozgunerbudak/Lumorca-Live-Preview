import catalogs from "./messages.json";

export type Language = keyof typeof catalogs;
export const messages = catalogs;

export function selectLanguage(setting: unknown, display: string): Language {
  if (setting === "en" || setting === "tr") return setting;
  return /^tr(?:-|$)/i.test(display) ? "tr" : "en";
}

const dynamicKeys = Object.keys(catalogs.en)
  .filter((key) => key.includes("{0}"))
  .map((key) => ({
    key,
    pattern: new RegExp(
      "^" +
        key
          .split(/\{\d+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("(.+?)") +
        "$",
    ),
  }));

export function translate(
  language: Language,
  key: string,
  ...values: unknown[]
): string {
  const catalog: Record<string, string> = catalogs[language];
  const existing = Object.hasOwn(catalog, key) ? catalog[key] : undefined;
  if (existing)
    return existing.replace(/\{(\d+)\}/g, (token, id: string) =>
      String(values[Number(id)] ?? token),
    );
  if (language === "tr" && !values.length) {
    for (const item of dynamicKeys) {
      const match = item.pattern.exec(key);
      if (match) return translate(language, item.key, ...match.slice(1));
    }
  }
  return key.replace(/\{(\d+)\}/g, (token, id: string) =>
    String(values[Number(id)] ?? token),
  );
}
