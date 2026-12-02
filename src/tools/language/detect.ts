import { francAll } from "franc-min";
import { canonical, displayName } from "./locales";

const SCRIPTS = [
    "Latin", "Cyrillic", "Greek", "Arabic", "Hebrew", "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam",
    "Sinhala", "Thai", "Lao", "Tibetan", "Myanmar", "Georgian", "Hangul", "Hiragana", "Katakana", "Han", "Khmer", "Ethiopic", "Armenian", "Mongolian", "Thaana", "Syriac",
];
const SCRIPT_RE = SCRIPTS.map((s) => [s, new RegExp(`\\p{Script=${s}}`, "gu")] as const);

export function scriptMix(text: string) {
    const counts = SCRIPT_RE.map(([name, re]) => ({ name, count: text.match(re)?.length ?? 0 })).filter((x) => x.count);
    const total = counts.reduce((a, b) => a + b.count, 0);
    return counts.sort((a, b) => b.count - a.count).map((x) => ({ ...x, share: total ? x.count / total : 0 }));
}

/** ISO 639-3 from franc → BCP 47 where one exists. */
export function toBcp47(iso3: string) {
    return canonical(iso3) ?? iso3;
}

export interface Guess { code: string; name: string; score: number }

export function detectOffline(text: string, limit = 5): Guess[] {
    const all = francAll(text, { minLength: 3 }).filter(([c]) => c !== "und").slice(0, limit);
    return all.map(([c, score]) => {
        const code = toBcp47(c);
        return { code, name: displayName(code) || c, score };
    });
}
