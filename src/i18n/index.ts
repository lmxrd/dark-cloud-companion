import { en, type MessageKey } from "./en";

export type { MessageKey };
const defaultLocale = "en";
const locales = ["en"] as const;
type Locale = (typeof locales)[number];

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en };

/** Whether there is a string for `key` (for keys made from data, such as a plan's variant). */
export const hasMessage = (key: string): key is MessageKey => key in en;

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

const translators = new Map<Locale, Translate>();

/** `useTranslations` outside components (a class component, module code): it is not a hook. */
export const getTranslations = (locale: Locale = defaultLocale): Translate =>
  useTranslations(locale);

/**
 * The translate function for a locale. It is the same function on every call, so components can list
 * it as a memo or effect dependency without recomputing on every render.
 */
export function useTranslations(locale: Locale = defaultLocale): Translate {
  let t = translators.get(locale);
  if (!t) {
    const dict = dictionaries[locale];
    t = (key, vars) => {
      const s = dict[key] ?? en[key];
      return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : s;
    };
    translators.set(locale, t);
  }
  return t;
}
