import type { Action, ActionResult } from "./actions";
import { payloadOf } from "./parse";

const r = (toolId: string, summary: string, extra: Partial<ActionResult> = {}): ActionResult => ({ toolId, summary, ...extra });

/** "german" / "de" / "português" → "de" */
function langCode(name: string): string | null {
    const k = name.trim().toLowerCase();
    if (!k) return null;
    const dn = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
    if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(k)) {
        try {
            const c = Intl.getCanonicalLocales(k)[0];
            if (dn.of(c)) return c;
        } catch {
            /* not a tag */
        }
    }
    const A = "abcdefghijklmnopqrstuvwxyz";
    for (const a of A) for (const b of A) if (dn.of(a + b)?.toLowerCase() === k) return a + b;
    const alias: Record<string, string> = { chinese: "zh", mandarin: "zh", "traditional chinese": "zh-Hant", farsi: "fa", filipino: "fil", bangla: "bn", "brazilian portuguese": "pt-BR" };
    return alias[k] ?? null;
}

const CURRENCIES = /\b(usd|eur|gbp|jpy|inr|bdt|cny|aud|cad|chf|sek|nok|dkk|pln|brl|mxn|krw|rub|try|zar|sgd|hkd|aed|sar)\b/i;

function twoBlocks(text: string) {
    return [...text.matchAll(/```[\w-]*\n?([\s\S]*?)```/g)].map((x) => x[1].trim());
}

export const languageActions: Action[] = [
    // Translate: "translate to german: hello", "translate 'hola' to english", "how do you say thank you in japanese"
    (text, l) => {
        if (!/\btranslat(e|ion)\b|\bhow (?:do you|to) say\b/.test(l)) return null;
        const to = l.match(/\b(?:to|into|in)\s+([a-z][a-z -]{1,24}?)(?=\s*[:\n"“'`]|\s*\??$|\s+(?:please|text))/)?.[1];
        const target = to ? langCode(to) : null;
        const input =
            payloadOf(text) ||
            text.match(/^\s*translate\s+(.+?)\s+(?:to|into)\s+[a-z -]+\??$/i)?.[1] ||
            text.match(/how (?:do you|to) say\s+(.+?)\s+in\s+[a-z -]+\??$/i)?.[1] ||
            "";
        const name = target ? new Intl.DisplayNames(["en"], { type: "language" }).of(target) : "";
        if (!input) return r("translator", target ? `Opened the Translator set to ${name}.` : "Opened the Translator.", { handoff: target ? { target } : {}, open: true });
        return r("translator", `Translating to ${name || "your chosen language"} on your device in the Translator.`, { handoff: { input, ...(target ? { target } : {}) }, open: true });
    },

    // Detect language
    async (text, l) => {
        if (!/\b(detect|identify|guess)\b.*\blanguage\b|\bwhat language\b|\bwhich language\b/.test(l)) return null;
        const input = payloadOf(text) || (/^(detect|identify|guess)\b/.test(l) ? text.replace(/^.*?\blanguage\b\s*(?:of)?\s*(?:this|the text)?\s*/i, "").trim() : "");
        if (!input) return r("language-detector", "Opened the Language Detector.");
        const { detectOffline } = await import("@/tools/language/detect");
        const g = detectOffline(input, 3);
        if (!g.length) return r("language-detector", "I couldn't tell. Try a longer piece of text.", { error: true, handoff: { input } });
        return r("language-detector", `That looks like ${g[0].name} (${g[0].code}).`, { output: g.map((x) => `${x.name} (${x.code})  ${x.score.toFixed(2)}`).join("\n"), handoff: { input } });
    },

    // Transliterate / romanize / slugify
    async (text, l) => {
        const m = l.match(/\b(transliterat\w*|romani[sz]\w*|slugify|slug|remove accents|strip accents|to latin)\b/);
        if (!m) return null;
        const input = payloadOf(text, new RegExp(String.raw`^.*?\b${m[1]}\b\s*(?:of|for|this|text)?\s*:?\s*`, "i"));
        if (!input) return r("transliteration", "Opened Transliteration.");
        const anyAscii = (await import("any-ascii")).default;
        let output: string;
        if (/slug/.test(m[1])) output = anyAscii(input).replace(/['’]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join("-");
        else if (/accent/.test(m[1])) output = input.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC");
        else output = anyAscii(input);
        return r("transliteration", /slug/.test(m[1]) ? "URL slug:" : /accent/.test(m[1]) ? "Accents removed:" : "In Latin letters:", { output, handoff: { input } });
    },

    // Readability
    async (text, l) => {
        if (!/\b(readability|flesch|gunning|reading (?:time|level|ease)|grade level)\b/.test(l)) return null;
        const input = payloadOf(text, /^.*?\b(?:readability|flesch(?:[- ]kincaid)?|gunning fog|reading (?:time|level|ease)|grade level)\b\s*(?:score)?\s*(?:of|for)?\s*:?\s*/i);
        if (!input) return r("readability", "Opened Readability & Text Stats.");
        const { analyze, easeLabel } = await import("@/tools/language/readability");
        const s = analyze(input);
        const fre = s.scores.find((x) => x.key === "fre")?.value ?? 0;
        const fk = s.scores.find((x) => x.key === "fk")?.value ?? 0;
        const min = s.readMin < 1 ? `${Math.max(1, Math.round(s.readMin * 60))} sec` : `${Math.round(s.readMin)} min`;
        return r("readability", `${easeLabel(fre)} (Flesch ${fre}, grade ${fk}).`, { output: `${s.words} words · ${s.sentences} sentences · ${min} to read\nFlesch Reading Ease ${fre}\nFlesch–Kincaid Grade ${fk}${s.longSentences.length ? `\n${s.longSentences.length} sentence(s) over 25 words` : ""}`, handoff: { input } });
    },

    // Number/currency formatting: "format 1234.5 as eur in de-DE", "1234567 in hi-IN"
    (text, l) => {
        const m = text.match(/^(?:format\s+)?(-?[\d.,]*\d)\s+(?:as\s+([a-z]{3}|percent|compact)\s+)?(?:in|for)\s+([a-z]{2,3}(?:-[a-z0-9]{2,8})+|[a-z]{2})\s*$/i);
        if (!m || (!/\bformat\b/.test(l) && !m[2] && !m[3].includes("-"))) return null;
        const value = Number(m[1].replace(/,/g, ""));
        let locale: string;
        try {
            locale = Intl.getCanonicalLocales(m[3])[0];
        } catch {
            return null;
        }
        const kind = m[2]?.toLowerCase();
        const cur = kind && CURRENCIES.test(kind) ? kind.toUpperCase() : kind && /^[a-z]{3}$/.test(kind) && kind !== "pct" && kind !== "percent" ? kind.toUpperCase() : undefined;
        const opts: Intl.NumberFormatOptions = cur ? { style: "currency", currency: cur } : kind === "percent" ? { style: "percent" } : kind === "compact" ? { notation: "compact" } : {};
        try {
            const output = new Intl.NumberFormat(locale, opts).format(value);
            return r("intl-formatter", `${value} formatted for ${locale}:`, { output, handoff: { kind: "number", locales: locale, value: String(value), ...(cur ? { currency: cur } : {}) } });
        } catch (e) {
            return r("intl-formatter", e instanceof Error ? e.message : String(e), { error: true });
        }
    },

    // Locale / language codes: "locale en-GB", "language code for german", "parse bcp 47 zh-Hant-TW"
    (text, l) => {
        let m = l.match(/\b(?:language|iso 639|locale)\s+code\s+(?:for|of)\s+([a-z ]+?)\??$/);
        if (m) {
            const c = langCode(m[1]);
            if (!c) return null;
            return r("locale-lookup", `The ISO 639 code for ${m[1].trim()} is "${c}".`, { output: c, handoff: { input: c } });
        }
        m = text.match(/\b(?:locale|bcp[\s-]?47|language tag)\b\s*:?\s+([a-z]{2,3}(?:-[a-z0-9]{2,8})*)\s*$/i);
        if (!m) return null;
        try {
            const loc = new Intl.Locale(m[1]);
            const name = new Intl.DisplayNames(["en"], { type: "language" }).of(loc.baseName);
            const max = loc.maximize();
            return r("locale-lookup", `${loc.toString()} is ${name}.`, { output: `Language ${loc.language}${max.script ? ` · script ${max.script}` : ""}${max.region ? ` · region ${max.region}` : ""}\nMaximized ${max.toString()}`, handoff: { input: m[1] } });
        } catch (e) {
            return r("locale-lookup", `"${m[1]}" isn't a valid language tag.`, { error: true, handoff: { input: m[1] } });
        }
    },

    // ICU messages
    (text, l) => {
        if (!/\bicu\b|\bmessageformat\b|\{\s*\w+\s*,\s*(plural|select|selectordinal)\s*,/.test(l)) return null;
        const input = payloadOf(text) || text.match(/\{[\s\S]*\}/)?.[0] || "";
        return r("icu-message", input ? "Opened your message in the ICU MessageFormat Tester." : "Opened the ICU MessageFormat Tester.", input ? { handoff: { input } } : {});
    },

    // i18n file diff: needs a translation keyword and two code blocks
    (text, l) => {
        if (!/\b(missing (?:keys|translations?)|i18n|translation files?|locale files?|untranslated)\b/.test(l)) return null;
        const [left, right] = twoBlocks(text);
        if (!left || !right) return r("i18n-diff", "Opened i18n File Diff. Paste the reference file on the left and the translation on the right.");
        return r("i18n-diff", "Compared the two translation files.", { handoff: { left, right } });
    },
];
