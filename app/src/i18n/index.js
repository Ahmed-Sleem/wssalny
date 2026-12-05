import ar from "./ar.json" with { type: "json" };
import en from "./en.json" with { type: "json" };

export const DICTS = Object.freeze({ ar, en });

/**
 * Resolve localized message string for a key with safe fallback to English, then key itself.
 */
export function t(locale, key) {
  const dict = locale === "ar" ? DICTS.ar : DICTS.en;
  return dict[key] ?? DICTS.en[key] ?? key;
}

/**
 * Apply RTL/LTR direction and document lang attribute cleanly.
 */
export function applyLocaleToDocument(doc, locale) {
  const isAr = locale === "ar";
  doc.documentElement.lang = isAr ? "ar" : "en";
  doc.documentElement.dir = isAr ? "rtl" : "ltr";
}
