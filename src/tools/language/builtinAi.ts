/** Chrome's built-in on-device AI APIs (Translator and LanguageDetector, Chrome 138+). */

export type Availability = "unavailable" | "downloadable" | "downloading" | "available";

interface Monitor {
    addEventListener(type: "downloadprogress", cb: (e: { loaded: number }) => void): void;
}
interface CreateOptions {
    monitor?: (m: Monitor) => void;
    signal?: AbortSignal;
}

export interface BuiltinTranslator {
    translate(text: string, opts?: { signal?: AbortSignal }): Promise<string>;
    translateStreaming?(text: string, opts?: { signal?: AbortSignal }): AsyncIterable<string>;
    destroy?(): void;
}
interface TranslatorStatic {
    availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>;
    create(o: { sourceLanguage: string; targetLanguage: string } & CreateOptions): Promise<BuiltinTranslator>;
}

export interface BuiltinDetector {
    detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]>;
}
interface DetectorStatic {
    availability(): Promise<Availability>;
    create(o?: CreateOptions): Promise<BuiltinDetector>;
}

/** Some embedded Chromium builds never settle availability(); treat that as unavailable. */
function withTimeout<T>(p: Promise<T>, fallback: T, ms = 3000): Promise<T> {
    return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

const g = globalThis as unknown as { Translator?: TranslatorStatic; LanguageDetector?: DetectorStatic };

export const hasTranslator = () => typeof g.Translator?.create === "function";
export const hasDetector = () => typeof g.LanguageDetector?.create === "function";

export async function translatorAvailability(sourceLanguage: string, targetLanguage: string): Promise<Availability> {
    if (!hasTranslator()) return "unavailable";
    try {
        return await withTimeout(g.Translator!.availability({ sourceLanguage, targetLanguage }), "unavailable");
    } catch {
        return "unavailable";
    }
}

export function createTranslator(sourceLanguage: string, targetLanguage: string, onProgress?: (p: number) => void) {
    return g.Translator!.create({
        sourceLanguage,
        targetLanguage,
        monitor: (m) => m.addEventListener("downloadprogress", (e) => onProgress?.(e.loaded)),
    });
}

let detector: Promise<BuiltinDetector> | null = null;
export async function detectorAvailability(): Promise<Availability> {
    if (!hasDetector()) return "unavailable";
    try {
        return await withTimeout(g.LanguageDetector!.availability(), "unavailable");
    } catch {
        return "unavailable";
    }
}
export function getDetector(onProgress?: (p: number) => void) {
    detector ??= g.LanguageDetector!.create({ monitor: (m) => m.addEventListener("downloadprogress", (e) => onProgress?.(e.loaded)) }).catch((e) => {
        detector = null;
        throw e;
    });
    return detector;
}
