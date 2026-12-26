import type { Locale } from "./i18n";

/** Localized pages: /es, /fr, /de, /pt and their personal, business and answers pages. */
const LOCALIZED = /^\/(es|fr|de|pt)(?:\/(?:personal|business|answers))?\/?$/;

/** The language a page is written in, from its path. Everything else is English. */
export const localeOfPath = (path: string | null): "en" | Locale => (LOCALIZED.exec(path ?? "")?.[1] as Locale | undefined) ?? "en";
