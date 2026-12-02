export function syllables(word: string): number {
    let w = word.toLowerCase().replace(/[^a-z]/g, "");
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, "").replace(/^y/, "");
    const groups = w.match(/[aeiouy]{1,2}/g);
    return Math.max(1, groups?.length ?? 1);
}

const STOP = new Set(
    "a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those i you he she we they me him her us them my your his our their not no do does did have has had will would can could should may might must so than then there here what which who whom when where why how all any each few more most other some such only own same too very just also into over under again about up down out off".split(" "),
);

export interface Stats {
    words: number; sentences: number; paragraphs: number; chars: number; letters: number; syllables: number;
    complex: number; longSentences: { text: string; words: number }[]; unique: number;
    top: [string, number][];
    scores: { key: string; name: string; value: number; hint: string }[];
    readMin: number; speakMin: number;
}

export function analyze(text: string, locale = "en"): Stats {
    const wordSeg = new Intl.Segmenter(locale, { granularity: "word" });
    const sentSeg = new Intl.Segmenter(locale, { granularity: "sentence" });
    const words = [...wordSeg.segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
    const sentences = [...sentSeg.segment(text)].map((s) => s.segment.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
    const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const letters = words.reduce((n, w) => n + (w.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0);
    const syl = words.map(syllables);
    const totalSyl = syl.reduce((a, b) => a + b, 0);
    const complex = syl.filter((n, i) => n >= 3 && !/^[A-Z]/.test(words[i])).length;
    const polys = syl.filter((n) => n >= 3).length;

    const freq = new Map<string, number>();
    for (const w of words) {
        const k = w.toLocaleLowerCase(locale);
        if (k.length > 2 && !STOP.has(k) && !/^\d+$/.test(k)) freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    const W = words.length || 1, S = sentences.length || 1;
    const wps = W / S, spw = totalSyl / W;
    const round = (n: number) => Math.round(Math.max(0, n) * 10) / 10;
    const scores = words.length
        ? [
              { key: "fre", name: "Flesch Reading Ease", value: Math.min(100, round(206.835 - 1.015 * wps - 84.6 * spw)), hint: "0–100, higher is easier. 60–70 is plain English." },
              { key: "fk", name: "Flesch–Kincaid Grade", value: round(0.39 * wps + 11.8 * spw - 15.59), hint: "US school grade needed to understand the text." },
              { key: "fog", name: "Gunning Fog", value: round(0.4 * (wps + 100 * (complex / W))), hint: "Years of education. Aim for 12 or less for a wide audience." },
              { key: "smog", name: "SMOG", value: round(1.043 * Math.sqrt(polys * (30 / S)) + 3.1291), hint: "Grade level. Most reliable with 30+ sentences." },
              { key: "cli", name: "Coleman–Liau", value: round(0.0588 * ((letters / W) * 100) - 0.296 * ((S / W) * 100) - 15.8), hint: "Grade level from letters per word." },
              { key: "ari", name: "Automated Readability", value: round(4.71 * (letters / W) + 0.5 * wps - 21.43), hint: "Grade level from characters and sentence length." },
          ]
        : [];
    return {
        words: words.length,
        sentences: sentences.length,
        paragraphs,
        chars: [...text].length,
        letters,
        syllables: totalSyl,
        complex,
        unique: new Set(words.map((w) => w.toLocaleLowerCase(locale))).size,
        longSentences: sentences
            .map((s) => ({ text: s, words: [...wordSeg.segment(s)].filter((x) => x.isWordLike).length }))
            .filter((s) => s.words > 25)
            .sort((a, b) => b.words - a.words),
        top: [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12),
        scores,
        readMin: words.length / 238,
        speakMin: words.length / 150,
    };
}

export function easeLabel(fre: number) {
    if (fre >= 90) return "Very easy";
    if (fre >= 80) return "Easy";
    if (fre >= 70) return "Fairly easy";
    if (fre >= 60) return "Plain English";
    if (fre >= 50) return "Fairly difficult";
    if (fre >= 30) return "Difficult";
    return "Very difficult";
}
