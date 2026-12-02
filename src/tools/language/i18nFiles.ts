import * as yaml from "js-yaml";

export type FileFormat = "json" | "yaml" | "properties" | "po";

export function detectFormat(s: string): FileFormat {
    const t = s.trim();
    if (t.startsWith("{")) return "json";
    if (/^\s*msgid\s+"/m.test(t)) return "po";
    if (/^[\w.-]+\s*[=]/m.test(t) && !/^[\w.-]+:\s/m.test(t)) return "properties";
    return "yaml";
}

function flatten(obj: unknown, prefix = "", out: Map<string, string> = new Map()) {
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
    } else if (Array.isArray(obj)) {
        obj.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
    } else if (prefix) {
        out.set(prefix, obj == null ? "" : String(obj));
    }
    return out;
}

function parseProperties(s: string) {
    const out = new Map<string, string>();
    const lines = s.replace(/\\\r?\n\s*/g, "").split(/\r?\n/);
    for (const line of lines) {
        if (/^\s*([#!]|$)/.test(line)) continue;
        const m = line.match(/^\s*((?:\\.|[^=:\s])+)\s*[=:]?\s*(.*)$/);
        if (m) out.set(m[1].replace(/\\(.)/g, "$1"), m[2].replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
    return out;
}

function parsePo(s: string) {
    const out = new Map<string, string>();
    const str = (chunk: string) => [...chunk.matchAll(/"((?:\\.|[^"\\])*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join("");
    for (const block of s.split(/\r?\n\s*\r?\n/)) {
        const ctx = block.match(/^msgctxt\s+((?:".*"\s*)+)/m);
        const id = block.match(/^msgid\s+((?:".*"\s*)+)/m);
        if (!id) continue;
        const key = (ctx ? str(ctx[1]) + "\u0004" : "") + str(id[1]);
        if (!key) continue;
        const plural = [...block.matchAll(/^msgstr\[(\d+)\]\s+((?:".*"\s*)+)/gm)];
        if (plural.length) plural.forEach((m) => out.set(`${key}[${m[1]}]`, str(m[2])));
        else {
            const v = block.match(/^msgstr\s+((?:".*"\s*)+)/m);
            out.set(key, v ? str(v[1]) : "");
        }
    }
    return out;
}

export function parseFile(s: string, format: FileFormat): Map<string, string> {
    if (!s.trim()) return new Map();
    if (format === "json") return flatten(JSON.parse(s));
    if (format === "yaml") return flatten(yaml.load(s));
    if (format === "properties") return parseProperties(s);
    return parsePo(s);
}

const PLACEHOLDER = /\{\{\s*[\w.]+\s*\}\}|\$\{[\w.]+\}|\{[\w.]+(?=[,}])|%(?:\d+\$)?[-+ 0#]*\d*(?:\.\d+)?[sdifuxXeEgGc@]|%\{[\w.]+\}|(?<![\w:]):[a-zA-Z_]\w*|<\/?\w+>/g;

export function placeholders(s: string): string[] {
    const norm = (p: string) => {
        const t = p.replace(/\s+/g, "");
        return t.startsWith("{") && !t.endsWith("}") ? t + "}" : t;
    };
    return [...new Set((s.match(PLACEHOLDER) ?? []).map(norm))].sort();
}

export function unflatten(entries: Iterable<[string, string]>) {
    const root: Record<string, unknown> = {};
    for (const [key, value] of entries) {
        const parts = key.split(".");
        let node = root;
        parts.forEach((p, i) => {
            if (i === parts.length - 1) node[p] = value;
            else {
                if (typeof node[p] !== "object" || node[p] === null) node[p] = {};
                node = node[p] as Record<string, unknown>;
            }
        });
    }
    return root;
}
