import { isLocale, LOCALES, type Locale } from "@devmoter/contracts";

export type ThemePreference = "system" | "light" | "dark";

export interface Preferences {
  theme: ThemePreference;
  locale: Locale;
  sidebarCollapsed: boolean;
}

export const PREFERENCES_KEY = "devmoter-home:preferences";

/** Uses the first browser language HOME supports. Japanese is the default when no language is reported. */
export function defaultLocale(languages: readonly string[]): Locale {
  if (languages.length === 0) return "ja";
  for (const lang of languages) {
    const matched = matchLocale(lang);
    if (matched) return matched;
  }
  return "en";
}

/** Maps a BCP 47 tag to a HOME locale. Traditional Chinese covers Hant scripts and TW/HK/MO regions. */
export function matchLocale(lang: string): Locale | undefined {
  const tag = lang.toLowerCase();
  if (tag.startsWith("ja")) return "ja";
  if (tag.startsWith("en")) return "en";
  if (tag.startsWith("zh")) return /-(hant|tw|hk|mo)(-|$)/.test(tag) ? "zh-Hant" : "zh-Hans";
  return undefined;
}

/** Language names are written in each language, so they are never translated. */
export const LOCALE_NAMES: Record<Locale, string> = {
  ja: "日本語",
  en: "English",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文"
};

/** Next language in the order of LOCALES, used by the command palette toggle. */
export function nextLocale(current: Locale): Locale {
  return LOCALES[(LOCALES.indexOf(current) + 1) % LOCALES.length] ?? current;
}

/** Accepts only the known non-sensitive fields; anything else in storage is ignored. */
export function parsePreferences(raw: string | null, fallbackLocale: Locale): Preferences {
  const result: Preferences = { theme: "system", locale: fallbackLocale, sidebarCollapsed: false };
  if (!raw) return result;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.theme === "light" || value.theme === "dark" || value.theme === "system") result.theme = value.theme;
    if (isLocale(value.locale)) result.locale = value.locale;
    if (typeof value.sidebarCollapsed === "boolean") result.sidebarCollapsed = value.sidebarCollapsed;
  } catch {
    // Corrupt storage falls back to defaults.
  }
  return result;
}

export function serializePreferences(preferences: Preferences): string {
  const { theme, locale, sidebarCollapsed } = preferences;
  return JSON.stringify({ theme, locale, sidebarCollapsed });
}
