export const COMMON_LOCALES = [
    "en-US", "en-GB", "en-IN", "de-DE", "fr-FR", "es-ES", "es-MX", "pt-BR", "pt-PT", "it-IT", "nl-NL", "sv-SE", "nb-NO", "da-DK", "fi-FI",
    "pl-PL", "cs-CZ", "ru-RU", "uk-UA", "tr-TR", "el-GR", "he-IL", "ar-EG", "ar-SA", "fa-IR", "hi-IN", "bn-BD", "bn-IN", "ur-PK", "ta-IN",
    "th-TH", "vi-VN", "id-ID", "ms-MY", "zh-CN", "zh-TW", "zh-HK", "ja-JP", "ko-KR", "sw-KE",
];

const cache = new Map<string, Intl.DisplayNames>();
function names(type: Intl.DisplayNamesType, inLocale = "en") {
    const k = `${type}:${inLocale}`;
    if (!cache.has(k)) cache.set(k, new Intl.DisplayNames([inLocale], { type, fallback: "none" }));
    return cache.get(k)!;
}

export function displayName(code: string, type: Intl.DisplayNamesType = "language", inLocale = "en"): string {
    try {
        return names(type, inLocale).of(code) ?? "";
    } catch {
        return "";
    }
}

export function canonical(tag: string): string | null {
    try {
        return Intl.getCanonicalLocales(tag.trim())[0] ?? null;
    } catch {
        return null;
    }
}

/** Splits "en-US, de-DE ja" into valid canonical tags. */
export function parseLocaleList(s: string): { valid: string[]; invalid: string[] } {
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const t of s.split(/[\s,;]+/).filter(Boolean)) {
        const c = canonical(t);
        if (c) {
            if (!valid.includes(c)) valid.push(c);
        } else invalid.push(t);
    }
    return { valid, invalid };
}

export const LANGUAGE_OPTIONS = [
    "ar", "bn", "bg", "ca", "zh", "zh-Hant", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "gu", "he", "hi", "hu", "id", "it", "ja",
    "kn", "ko", "lv", "lt", "ms", "ml", "mr", "nb", "fa", "pl", "pt", "pa", "ro", "ru", "sr", "sk", "sl", "es", "sw", "sv", "ta", "te", "th",
    "tr", "uk", "ur", "vi",
].map((code) => ({ code, name: displayName(code) || code })).sort((a, b) => a.name.localeCompare(b.name));
