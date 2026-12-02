export type Level = "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "unknown";
export type Format = "json" | "logfmt" | "access" | "syslog" | "text";

export const LEVELS: Level[] = ["fatal", "error", "warn", "info", "debug", "trace", "unknown"];

export interface LogEntry {
    id: number;
    line: number;
    raw: string;
    time?: string;
    ts?: number;
    level: Level;
    source?: string;
    message: string;
    fields: Record<string, unknown>;
    extra?: string;
    format: Format;
}

const LEVEL_ALIASES: Record<string, Level> = {
    fatal: "fatal", crit: "fatal", critical: "fatal", emerg: "fatal", emergency: "fatal", alert: "fatal", panic: "fatal", f: "fatal",
    error: "error", err: "error", severe: "error", e: "error",
    warn: "warn", warning: "warn", w: "warn",
    info: "info", information: "info", informational: "info", notice: "info", i: "info",
    debug: "debug", dbg: "debug", d: "debug", fine: "debug",
    trace: "trace", verbose: "trace", finest: "trace", finer: "trace", t: "trace", v: "trace",
};
const LEVEL_WORDS = "fatal|crit(?:ical)?|emerg(?:ency)?|alert|panic|error|err|severe|warn(?:ing)?|info(?:rmation)?|notice|debug|dbg|trace|verbose";

export function toLevel(v: unknown): Level {
    if (typeof v === "number") return v >= 60 ? "fatal" : v >= 50 ? "error" : v >= 40 ? "warn" : v >= 30 ? "info" : v >= 20 ? "debug" : "trace";
    if (typeof v !== "string") return "unknown";
    return LEVEL_ALIASES[v.trim().toLowerCase()] ?? (/^\d+$/.test(v) ? toLevel(Number(v)) : "unknown");
}

const pick = (o: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
        if (o[k] !== undefined && o[k] !== null && o[k] !== "") return { key: k, value: o[k] };
        if (k.includes(".")) {
            const v = k.split(".").reduce<unknown>((a, p) => (a && typeof a === "object" ? (a as Record<string, unknown>)[p] : undefined), o);
            if (v !== undefined && v !== null && v !== "") return { key: k, value: v };
        }
    }
    return undefined;
};
const TIME_KEYS = ["@timestamp", "timestamp", "time", "ts", "datetime", "date", "t", "asctime", "eventTime"];
const LEVEL_KEYS = ["level", "severity", "lvl", "loglevel", "log.level", "levelname", "level_name", "status"];
const MSG_KEYS = ["msg", "message", "@message", "event", "text", "log"];
const SRC_KEYS = ["logger", "logger_name", "name", "service", "service.name", "module", "component", "source", "channel", "caller"];

function toTime(v: unknown): { time: string; ts?: number } | undefined {
    if (typeof v === "number") {
        const ms = v > 1e14 ? v / 1000 : v > 1e11 ? v : v * 1000;
        const d = new Date(ms);
        return isNaN(+d) ? undefined : { time: d.toISOString(), ts: +d };
    }
    if (typeof v !== "string") return undefined;
    return { time: v, ts: parseTs(v) };
}

export function parseTs(s: string): number | undefined {
    const n = s.trim().replace(",", ".").replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T");
    if (/^\d{4}-\d{2}-\d{2}/.test(n) || /^[A-Z][a-z]{2},? /.test(n) || /^\d{2}\/[A-Z][a-z]{2}\/\d{4}/.test(n)) {
        const t = Date.parse(n.replace(/^(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):/, "$2 $1 $3 "));
        return isNaN(t) ? undefined : t;
    }
    return undefined;
}

const str = (v: unknown) => (typeof v === "string" ? v : v === undefined ? "" : JSON.stringify(v));

function fromObject(o: Record<string, unknown>, format: Format): Omit<LogEntry, "id" | "line" | "raw"> {
    const t = pick(o, TIME_KEYS);
    const l = pick(o, LEVEL_KEYS);
    const m = pick(o, MSG_KEYS);
    const s = pick(o, SRC_KEYS);
    const tm = t && toTime(t.value);
    let level = l ? toLevel(l.value) : "unknown";
    if (level === "unknown" && l?.key === "status") level = statusLevel(Number(l.value));
    return { ...tm, level, source: s ? str(s.value) : undefined, message: m ? str(m.value) : "", fields: o, format };
}

function statusLevel(code: number): Level {
    return code >= 500 ? "error" : code >= 400 ? "warn" : code >= 100 ? "info" : "unknown";
}

const LOGFMT_PAIR = /([\w.@/-]+)=("(?:[^"\\]|\\.)*"|\S*)/g;
function parseLogfmt(line: string): Record<string, unknown> | undefined {
    const o: Record<string, unknown> = {};
    let n = 0;
    let rest = line;
    for (const m of line.matchAll(LOGFMT_PAIR)) {
        o[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1).replace(/\\(.)/g, "$1") : m[2];
        rest = rest.replace(m[0], "");
        n++;
    }
    return n >= 2 && rest.trim().length < line.length * 0.25 ? o : undefined;
}

const ACCESS = /^(\S+) \S+ (\S+) \[([^\]]+)\] "([^"]*)" (\d{3}) (\S+)(?: "([^"]*)" "([^"]*)")?(.*)$/;
const SYSLOG = /^(?:<(\d+)>)?([A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}) (\S+) ([^:[\s]+)(?:\[(\d+)\])?: ?(.*)$/;
const TS_HEAD = /^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:Z| ?[+-]\d{2}:?\d{2})?|\d{2}:\d{2}:\d{2}(?:[.,]\d+)?)\]?\s*/;
const LEVEL_HEAD = new RegExp(`^(?:(\\w[\\w-]*)\\.)?[\\[(<]?(${LEVEL_WORDS})[\\])>]?(?::|\\s+-|\\s|$)\\s*`, "i");
const SRC_HEAD = /^(?:\[([^\]]{1,60})\]|([\w$.-]{2,60}(?:\[\d+\])?):)\s+/;
const LEVEL_ANY = new RegExp(`\\b(${LEVEL_WORDS})\\b`, "i");

function parseHeader(line: string): Omit<LogEntry, "id" | "line" | "raw"> | undefined {
    const trimmed = line.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
            const o = JSON.parse(trimmed);
            if (o && typeof o === "object" && !Array.isArray(o)) return fromObject(o, "json");
        } catch { /* not JSON */ }
    }
    let m = line.match(ACCESS);
    if (m) {
        const status = Number(m[5]);
        const fields: Record<string, unknown> = { ip: m[1], user: m[2] === "-" ? undefined : m[2], time: m[3], request: m[4], status, bytes: m[6] === "-" ? 0 : Number(m[6]) };
        if (m[7] !== undefined) Object.assign(fields, { referer: m[7], user_agent: m[8] });
        if (m[9]?.trim()) fields.extra = m[9].trim();
        return { time: m[3], ts: parseTs(m[3]), level: statusLevel(status), source: m[1], message: `${m[4]} → ${status}`, fields, format: "access" };
    }
    m = line.match(SYSLOG);
    if (m) {
        const pri = m[1] ? Number(m[1]) : undefined;
        const sev = pri !== undefined ? (["fatal", "fatal", "fatal", "error", "warn", "info", "info", "debug"] as Level[])[pri % 8] : undefined;
        const lv = m[6].match(LEVEL_HEAD);
        return {
            time: m[2], ts: parseTs(m[2]),
            level: sev ?? (lv ? toLevel(lv[2]) : keywordLevel(m[6], "info")),
            source: m[4],
            message: m[6],
            fields: { host: m[3], app: m[4], pid: m[5] ? Number(m[5]) : undefined, priority: pri },
            format: "syslog",
        };
    }
    const lf = !TS_HEAD.test(line) ? parseLogfmt(line) : undefined;
    if (lf) return fromObject(lf, "logfmt");

    let rest = line;
    const fields: Record<string, unknown> = {};
    const t = rest.match(TS_HEAD);
    if (t) rest = rest.slice(t[0].length);
    const lv = rest.match(LEVEL_HEAD);
    if (lv) {
        rest = rest.slice(lv[0].length);
        if (lv[1]) fields.environment = lv[1];
    }
    if (!t && !lv) return undefined;
    let source: string | undefined;
    for (let i = 0; i < 2; i++) {
        const s = rest.match(SRC_HEAD);
        if (!s) break;
        if (s[1]) {
            if (fields.thread) break;
            fields.thread = s[1];
        } else {
            source = s[2];
            rest = rest.slice(s[0].length);
            break;
        }
        rest = rest.slice(s[0].length);
    }
    if (!source && typeof fields.thread === "string") {
        source = fields.thread;
        delete fields.thread;
    }
    const level = lv ? toLevel(lv[2]) : keywordLevel(rest);
    const ctx = rest.match(/\s(\{.*\}|\[.*\])\s*(\[\])?\s*$/);
    if (ctx) {
        try {
            fields.context = JSON.parse(ctx[1]);
            rest = rest.slice(0, ctx.index);
        } catch { /* keep in message */ }
    }
    return { time: t?.[1], ts: t ? parseTs(t[1]) : undefined, level, source, message: rest, fields, format: "text" };
}

function keywordLevel(s: string, fallback: Level = "unknown"): Level {
    const m = s.match(LEVEL_ANY);
    return m ? toLevel(m[1]) : /\bexception\b|\bfailed\b|\btraceback\b/i.test(s) ? "error" : fallback;
}

export function parseLogs(text: string): LogEntry[] {
    const lines = text.replace(/^﻿/, "").split(/\r?\n/);
    const out: LogEntry[] = [];
    let prev: LogEntry | undefined;
    let prevHeader = false;
    lines.forEach((raw, i) => {
        if (!raw.trim()) {
            if (prev?.extra !== undefined) prev.extra += "\n";
            return;
        }
        const h = parseHeader(raw);
        if (!h && prev && prevHeader) {
            prev.extra = (prev.extra ?? "") + (prev.extra ? "\n" : "") + raw;
            prev.raw += "\n" + raw;
            if (prev.level === "unknown" && /exception|error|traceback/i.test(raw)) prev.level = "error";
            return;
        }
        const e: LogEntry = h
            ? { id: out.length, line: i + 1, raw, ...h }
            : { id: out.length, line: i + 1, raw, level: keywordLevel(raw), message: raw, fields: {}, format: "text" };
        out.push(e);
        prev = e;
        prevHeader = !!h;
    });
    for (const e of out) if (e.extra) e.extra = e.extra.replace(/\n+$/, "");
    return out;
}

export function detectFormat(entries: LogEntry[]): string {
    const counts = new Map<Format, number>();
    for (const e of entries) counts.set(e.format, (counts.get(e.format) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { json: "JSON lines", logfmt: "logfmt", access: "Access log", syslog: "Syslog", text: "Plain text" }[top ?? "text"];
}

export interface JsonBlock {
    label: string;
    kind: "entry" | "embedded" | "field";
    value: unknown;
    start?: number;
    end?: number;
}

const isContainer = (v: unknown): v is object => v !== null && typeof v === "object";
const MAX_SCAN = 200_000;

/** Finds balanced {…} / […] fragments in free text that parse as JSON. */
export function scanJson(text: string): { start: number; end: number; value: object }[] {
    const out: { start: number; end: number; value: object }[] = [];
    const s = text.length > MAX_SCAN ? text.slice(0, MAX_SCAN) : text;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c !== "{" && c !== "[") continue;
        const end = matchClose(s, i);
        if (end < 0) continue;
        try {
            const v = JSON.parse(s.slice(i, end + 1));
            if (isContainer(v) && Object.keys(v).length) {
                out.push({ start: i, end: end + 1, value: v });
                i = end;
            }
        } catch { /* not JSON, keep scanning inside */ }
    }
    return out;
}

function matchClose(s: string, from: number): number {
    const stack: string[] = [];
    let inStr = false;
    for (let i = from; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            if (c === "\\") i++;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === "{" || c === "[") stack.push(c === "{" ? "}" : "]");
        else if (c === "}" || c === "]") {
            if (stack.pop() !== c) return -1;
            if (!stack.length) return i;
        }
    }
    return -1;
}

/** Parses a string that holds JSON text into its value, otherwise returns undefined. */
export function parseJsonString(v: unknown): object | undefined {
    if (typeof v !== "string") return undefined;
    const t = v.trim();
    if (!((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]")))) return undefined;
    try {
        const p = JSON.parse(t);
        return isContainer(p) && Object.keys(p).length ? p : undefined;
    } catch {
        return undefined;
    }
}

/** Recursively replaces string values that contain JSON with the parsed value. */
export function deepDecode(v: unknown, depth = 0): unknown {
    if (depth > 8) return v;
    const p = parseJsonString(v);
    if (p) return deepDecode(p, depth + 1);
    if (Array.isArray(v)) return v.map((x) => deepDecode(x, depth + 1));
    if (isContainer(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepDecode(x, depth + 1)]));
    return v;
}

const blockCache = new WeakMap<LogEntry, JsonBlock[]>();

export function jsonBlocks(e: LogEntry): JsonBlock[] {
    const hit = blockCache.get(e);
    if (hit) return hit;
    const out: JsonBlock[] = [];
    if (e.format === "json") {
        out.push({ label: "Entry", kind: "entry", value: e.fields });
    } else {
        scanJson(e.raw).forEach((b, i, all) => out.push({ label: all.length > 1 ? `Embedded #${i + 1}` : "Embedded", kind: "embedded", ...b }));
        for (const [k, v] of Object.entries(e.fields)) {
            const p = parseJsonString(v);
            if (p) out.push({ label: k, kind: "field", value: p });
        }
    }
    blockCache.set(e, out);
    return out;
}

export function hasJson(e: LogEntry): boolean {
    if (e.format === "json") return true;
    if (!/[[{]/.test(e.raw)) return false;
    return jsonBlocks(e).length > 0;
}
