<script setup lang="ts">
import { useHandoff } from "@/composables/handoff";
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { refDebounced } from "@vueuse/core";
import { Braces, ChevronDown, ChevronRight, ChevronUp, ClipboardPaste, Download, FileUp, Filter, Search, Sparkles, WrapText, X } from "lucide-vue-next";
import { Btn, CodeArea, CopyButton, Notice, Panel, Tabs, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import { LEVELS, detectFormat, hasJson, jsonBlocks, parseLogs, type Level, type LogEntry } from "./logParse";
import LogJsonBlock from "./LogJsonBlock.vue";

const SAMPLES: Record<string, string> = {
    app: `2026-12-02 09:14:01.120 INFO  [main] com.acme.Server: Starting server on port 8080
2026-12-02 09:14:01.388 DEBUG [main] com.acme.db.Pool: Opened 10 connections to postgres://db:5432/app
2026-12-02 09:14:02.004 INFO  [main] com.acme.Server: Ready in 884 ms
2026-12-02 09:15:12.551 WARN  [http-3] com.acme.api.Auth: Token for user=1042 expires in 30s
2026-12-02 09:15:40.902 INFO  [http-7] com.acme.api.Orders: POST /orders 201 (48 ms) {"orderId":7781,"items":[{"sku":"A-1","qty":2},{"sku":"B-7","qty":1}],"total":59.9,"customer":{"id":1042,"tier":"gold"}}
2026-12-02 09:16:03.317 ERROR [http-2] com.acme.api.Orders: Failed to charge order 7781
java.lang.IllegalStateException: Payment gateway timeout
    at com.acme.pay.Gateway.charge(Gateway.java:88)
    at com.acme.api.Orders.create(Orders.java:142)
    at com.acme.http.Router.dispatch(Router.java:61)
Caused by: java.net.SocketTimeoutException: Read timed out
    at java.base/sun.nio.ch.NioSocketImpl.timedRead(NioSocketImpl.java:288)
2026-12-02 09:16:03.320 INFO  [http-2] com.acme.api.Orders: Retrying order 7781 (attempt 2/3)
2026-12-02 09:16:05.011 INFO  [http-2] com.acme.api.Orders: Order 7781 charged
2026-12-02 09:18:44.090 TRACE [sched-1] com.acme.jobs.Cleanup: Scanned 1204 sessions
2026-12-02 09:18:44.731 INFO  [sched-1] com.acme.jobs.Cleanup: Removed 87 expired sessions
2026-12-02 09:21:10.002 FATAL [main] com.acme.Server: Out of memory, shutting down`,
    json: [
        { time: "2026-12-02T09:14:01.120Z", level: 30, name: "api", msg: "server listening", port: 3000, pid: 4121 },
        { time: "2026-12-02T09:14:07.512Z", level: 30, name: "api", msg: "request completed", req: { method: "GET", url: "/health" }, res: { statusCode: 200 }, responseTime: 3 },
        { time: "2026-12-02T09:15:22.004Z", level: 40, name: "api", msg: "slow query", query: "SELECT * FROM orders WHERE user_id = $1", duration_ms: 1840 },
        { time: "2026-12-02T09:15:58.871Z", level: 50, name: "worker", msg: "job failed", job: { id: "j_91", type: "email" }, err: { type: "Error", message: "SMTP 421 service not available", stack: "Error: SMTP 421\n    at send (mailer.js:44:11)" } },
        { time: "2026-12-02T09:16:00.001Z", level: 20, name: "worker", msg: "retry scheduled", job: { id: "j_91" }, delay: 30000, payload: JSON.stringify({ to: ["ops@example.com"], template: "alert", vars: { count: 3 } }) },
        { "@timestamp": "2026-12-02T09:16:31.400Z", "log.level": "info", "service.name": "billing", message: "invoice sent", invoice_id: "inv_220" },
    ].map((o) => JSON.stringify(o)).join("\n"),
    access: `203.0.113.7 - - [02/Dec/2026:09:14:01 +0000] "GET / HTTP/1.1" 200 5120 "-" "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"
203.0.113.7 - - [02/Dec/2026:09:14:02 +0000] "GET /assets/app.js HTTP/1.1" 200 88412 "https://example.com/" "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"
198.51.100.23 - - [02/Dec/2026:09:14:30 +0000] "POST /api/login HTTP/1.1" 401 63 "https://example.com/login" "curl/8.4.0"
198.51.100.23 - - [02/Dec/2026:09:14:31 +0000] "POST /api/login HTTP/1.1" 401 63 "https://example.com/login" "curl/8.4.0"
192.0.2.44 - alice [02/Dec/2026:09:15:10 +0000] "GET /api/orders?page=2 HTTP/1.1" 200 2311 "-" "okhttp/4.12.0"
192.0.2.44 - alice [02/Dec/2026:09:15:12 +0000] "DELETE /api/orders/7781 HTTP/1.1" 500 128 "-" "okhttp/4.12.0"
203.0.113.9 - - [02/Dec/2026:09:16:00 +0000] "GET /wp-login.php HTTP/1.1" 404 162 "-" "Mozilla/5.0 (compatible; scanner)"`,
};

type Source = "paste" | "file";
const source = ref<Source>("paste");
const text = ref(SAMPLES.app);
const origin = ref("Sample");

const debouncedText = refDebounced(text, 250);
const entries = shallowRef<LogEntry[]>([]);
const format = computed(() => detectFormat(entries.value));
const bytes = computed(() => new Blob([text.value]).size);
const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);

// ---------- Loading ----------
const dragging = ref(false);
async function loadFile(f?: File | null) {
    if (!f) return;
    text.value = await f.text();
    origin.value = f.name;
}
function onDrop(e: DragEvent) {
    dragging.value = false;
    loadFile(e.dataTransfer?.files?.[0]);
}
async function paste() {
    text.value = await readClipboard();
    origin.value = "Clipboard";
    source.value = "paste";
}
function loadSample(k: string) {
    text.value = SAMPLES[k];
    origin.value = "Sample";
    source.value = "paste";
}

// ---------- Filters ----------
const view = ref<"table" | "plain">("table");
const query = ref("");
const useRegex = ref(false);
const matchCase = ref(false);
const wrap = ref(false);
const debouncedQuery = refDebounced(query, 200);
const levels = ref(new Set<Level>(LEVELS));
const jsonOnly = ref(false);
const decodeNested = ref(true);
const expandAllJson = ref(false);
const expanded = ref(new Set<number>());
function toggleExpand(e: LogEntry) {
    const s = new Set(expanded.value);
    s.has(e.id) ? s.delete(e.id) : s.add(e.id);
    expanded.value = s;
}
const isExpanded = (e: LogEntry) => expanded.value.has(e.id) || (expandAllJson.value && hasJson(e));
const jsonCount = computed(() => (jsonOnly.value || expandAllJson.value ? entries.value.filter(hasJson).length : 0));

const levelCounts = computed(() => {
    const c = Object.fromEntries(LEVELS.map((l) => [l, 0])) as Record<Level, number>;
    for (const e of entries.value) c[e.level]++;
    return c;
});
const presentLevels = computed(() => LEVELS.filter((l) => levelCounts.value[l]));

function toggleLevel(l: Level, only = false) {
    const s = new Set(levels.value);
    if (only) {
        const isOnly = s.size === 1 && s.has(l);
        levels.value = isOnly ? new Set(LEVELS) : new Set([l]);
        return;
    }
    s.has(l) ? s.delete(l) : s.add(l);
    levels.value = s;
}

const matcher = computed<{ re?: RegExp; error?: string }>(() => {
    const q = debouncedQuery.value;
    if (!q) return {};
    try {
        const src = useRegex.value ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return { re: new RegExp(src, matchCase.value ? "g" : "gi") };
    } catch (e) {
        return { error: (e as Error).message };
    }
});

const filtered = computed(() => {
    const re = matcher.value.re;
    const lv = levels.value;
    return entries.value.filter((e) => {
        if (!lv.has(e.level)) return false;
        if (jsonOnly.value && !hasJson(e)) return false;
        if (!re) return true;
        re.lastIndex = 0;
        return re.test(e.raw);
    });
});

const hasSource = computed(() => filtered.value.some((e) => e.source));
const hasTime = computed(() => filtered.value.some((e) => e.time));

const PAGE = 500;
const limit = ref(PAGE);
watch([debouncedQuery, levels, useRegex, matchCase, jsonOnly], () => (limit.value = PAGE));
const shown = computed(() => filtered.value.slice(0, limit.value));

/** Splits text into plain and matched segments for highlighting without v-html. */
function segments(s: string): { t: string; m: boolean }[] {
    const re = matcher.value.re;
    if (!re || !s) return [{ t: s, m: false }];
    const out: { t: string; m: boolean }[] = [];
    let last = 0;
    re.lastIndex = 0;
    for (const m of s.matchAll(re)) {
        if (!m[0]) break;
        if (m.index! > last) out.push({ t: s.slice(last, m.index), m: false });
        out.push({ t: m[0], m: true });
        last = m.index! + m[0].length;
    }
    if (last < s.length) out.push({ t: s.slice(last), m: false });
    return out;
}

// ---------- Timeline ----------
const BUCKETS = 60;
const timeline = computed(() => {
    const ts = filtered.value.filter((e) => e.ts !== undefined);
    if (ts.length < 2) return null;
    let min = Infinity, max = -Infinity;
    for (const e of ts) {
        if (e.ts! < min) min = e.ts!;
        if (e.ts! > max) max = e.ts!;
    }
    if (max === min) return null;
    const b = Array.from({ length: BUCKETS }, () => ({ err: 0, warn: 0, other: 0 }));
    for (const e of ts) {
        const i = Math.min(BUCKETS - 1, Math.floor(((e.ts! - min) / (max - min)) * BUCKETS));
        if (e.level === "error" || e.level === "fatal") b[i].err++;
        else if (e.level === "warn") b[i].warn++;
        else b[i].other++;
    }
    const peak = Math.max(...b.map((x) => x.err + x.warn + x.other));
    return { buckets: b, peak, min: new Date(min), max: new Date(max) };
});
const fmtDate = (d: Date) => d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });

// ---------- Selection ----------
const selectedId = ref<number | null>(null);
const selected = computed(() => (selectedId.value === null ? null : entries.value[selectedId.value]));
const selectedIndex = computed(() => (selectedId.value === null ? -1 : filtered.value.findIndex((e) => e.id === selectedId.value)));
const listEl = ref<HTMLElement>();

function select(e: LogEntry | undefined) {
    if (!e) return;
    selectedId.value = e.id;
    const i = filtered.value.indexOf(e);
    if (i >= limit.value) limit.value = i + PAGE;
    nextTick(() => listEl.value?.querySelector(`[data-id="${e.id}"]`)?.scrollIntoView({ block: "nearest" }));
}
function step(d: number) {
    const i = selectedIndex.value;
    select(filtered.value[i < 0 ? 0 : Math.max(0, Math.min(filtered.value.length - 1, i + d))]);
}
function onKey(ev: KeyboardEvent) {
    if (ev.key === "ArrowDown" || ev.key === "j") step(1);
    else if (ev.key === "ArrowUp" || ev.key === "k") step(-1);
    else if (ev.key === "Escape") selectedId.value = null;
    else return;
    ev.preventDefault();
}

watch(debouncedText, (t) => {
    entries.value = parseLogs(t);
    selectedId.value = null;
    expanded.value = new Set();
    limit.value = PAGE;
}, { immediate: true });

function flatten(o: unknown, prefix = "", out: [string, string][] = []): [string, string][] {
    if (o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length) {
        for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
    } else if (o !== undefined) {
        out.push([prefix, typeof o === "string" ? o : JSON.stringify(o)]);
    }
    return out;
}
const selectedBlocks = computed(() => (selected.value ? jsonBlocks(selected.value) : []));
/** The raw line split into text and the JSON fragments found in it. */
const breakdown = computed(() => {
    const e = selected.value;
    const parts = selectedBlocks.value.filter((b) => b.kind === "embedded");
    if (!e || !parts.length) return [];
    const out: { t: string; block?: number }[] = [];
    let last = 0;
    for (const b of parts) {
        if (b.start! > last) out.push({ t: e.raw.slice(last, b.start) });
        out.push({ t: e.raw.slice(b.start, b.end), block: selectedBlocks.value.indexOf(b) });
        last = b.end!;
    }
    if (last < e.raw.length) out.push({ t: e.raw.slice(last) });
    return out;
});
const blockEls = ref<HTMLElement[]>([]);
const focusBlock = (i: number) => blockEls.value[i]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
const selectedFields = computed(() => (selected.value ? flatten(selected.value.fields) : []));
const selectedJson = computed(() => {
    const e = selected.value;
    if (!e) return "";
    const { id: _id, raw: _raw, ts: _ts, ...rest } = e;
    return JSON.stringify(rest, null, 2);
});
function filterBy(v: string) {
    useRegex.value = false;
    query.value = v;
}

// ---------- Export ----------
function download(kind: "log" | "json") {
    const body = kind === "log" ? filtered.value.map((e) => e.raw).join("\n") : JSON.stringify(filtered.value.map(({ id: _i, ts: _t, ...r }) => r), null, 2);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: kind === "log" ? "text/plain" : "application/json" }));
    a.download = `filtered.${kind}`;
    a.click();
    URL.revokeObjectURL(a.href);
}
const filteredText = computed(() => filtered.value.map((e) => e.raw).join("\n"));

const LEVEL_CLASS: Record<Level, string> = {
    fatal: "bg-danger text-surface",
    error: "bg-danger-soft text-danger",
    warn: "bg-warn-soft text-warn",
    info: "bg-info-soft text-info",
    debug: "bg-subtle text-fg-muted",
    trace: "bg-subtle text-fg-subtle",
    unknown: "bg-subtle text-fg-subtle",
};
const LEVEL_BAR: Record<Level, string> = {
    fatal: "border-l-danger", error: "border-l-danger", warn: "border-l-warn", info: "border-l-info",
    debug: "border-l-line", trace: "border-l-line", unknown: "border-l-transparent",
};
const shortTime = (t?: string) => t?.replace(/^(\d{4}-\d{2}-\d{2})T/, "$1 ").replace(/Z$/, "") ?? "";

useHandoff<{ input?: string }>("log-viewer", (p) => {
    if (p.input == null) return;
    text.value = p.input;
    origin.value = "Chat";
    source.value = "paste";
});
</script>

<template>
    <ToolPage>
        <Panel title="Source">
            <template #actions>
                <Tabs v-model="source" size="sm" :options="[{ value: 'paste', label: 'Paste' }, { value: 'file', label: 'File' }]" />
            </template>

            <div v-if="source === 'paste'" class="flex flex-col gap-3">
                <CodeArea v-model="text" :wrap="false" height="11rem" placeholder="Paste log lines here…" @update:model-value="origin = 'Pasted'" />
                <div class="flex flex-wrap items-center gap-2">
                    <Btn size="sm" @click="paste"><ClipboardPaste /> Paste from clipboard</Btn>
                    <Btn size="sm" variant="ghost" :disabled="!text" @click="text = ''"><X /> Clear</Btn>
                    <span class="ml-auto flex flex-wrap items-center gap-1 text-xs text-fg-subtle">
                        <Sparkles class="size-3.5" /> Samples:
                        <Btn size="sm" variant="ghost" @click="loadSample('app')">App log</Btn>
                        <Btn size="sm" variant="ghost" @click="loadSample('json')">JSON</Btn>
                        <Btn size="sm" variant="ghost" @click="loadSample('access')">Access log</Btn>
                    </span>
                </div>
            </div>

            <label
                v-else
                class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors"
                :class="dragging ? 'border-ring bg-subtle' : 'border-line hover:bg-subtle'"
                @dragover.prevent="dragging = true"
                @dragleave.prevent="dragging = false"
                @drop.prevent="onDrop"
            >
                <FileUp class="size-7 text-fg-subtle" />
                <span class="text-sm font-medium text-fg">Drop a log file here, or click to choose one</span>
                <span class="text-xs text-fg-subtle">Plain text, JSON lines, logfmt, syslog and Apache/Nginx access logs. The file stays on your device.</span>
                <span v-if="origin !== 'Sample' && origin !== 'Pasted' && origin !== 'Clipboard'" class="chip mt-1">Loaded {{ origin }}</span>
                <input type="file" class="hidden" accept=".log,.txt,.out,.err,.json,.jsonl,.ndjson,text/plain" @change="loadFile(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
            </label>
        </Panel>

        <template v-if="entries.length">
            <Panel flush>
                <template #title>
                    <span class="flex flex-wrap items-baseline gap-x-2">
                        <span class="max-w-[16rem] truncate">{{ origin }}</span>
                        <span class="text-xs font-normal text-fg-subtle">{{ fmtSize(bytes) }} · {{ entries.length.toLocaleString() }} entries · {{ format }}</span>
                    </span>
                </template>
                <template #actions>
                    <Tabs v-model="view" size="sm" :options="[{ value: 'table', label: 'Table' }, { value: 'plain', label: 'Plain' }]" />
                    <CopyButton :text="filteredText" title="Copy filtered lines" />
                    <Btn size="sm" variant="ghost" title="Download filtered lines" @click="download('log')"><Download /> .log</Btn>
                    <Btn size="sm" variant="ghost" title="Download filtered entries as JSON" @click="download('json')"><Download /> .json</Btn>
                </template>

                <div class="flex flex-col gap-2 border-b border-line px-3 py-2">
                    <div class="flex flex-wrap items-center gap-2">
                        <div class="relative min-w-48 flex-1">
                            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
                            <input v-model="query" class="input h-8 py-0 pr-20 pl-8 font-mono" :class="matcher.error && 'outline-2 outline-danger'" spellcheck="false" placeholder="Search lines" aria-label="Search lines" />
                            <div class="absolute top-1/2 right-1 flex -translate-y-1/2 gap-0.5">
                                <button type="button" class="h-6 cursor-pointer rounded px-1.5 font-mono text-xs" :class="matchCase ? 'bg-inverse text-inverse-fg' : 'text-fg-subtle hover:bg-subtle'" title="Match case" :aria-pressed="matchCase" @click="matchCase = !matchCase">Aa</button>
                                <button type="button" class="h-6 cursor-pointer rounded px-1.5 font-mono text-xs" :class="useRegex ? 'bg-inverse text-inverse-fg' : 'text-fg-subtle hover:bg-subtle'" title="Regular expression" :aria-pressed="useRegex" @click="useRegex = !useRegex">.*</button>
                            </div>
                        </div>
                        <span class="text-xs text-fg-subtle">{{ filtered.length.toLocaleString() }} / {{ entries.length.toLocaleString() }}</span>
                        <Btn v-if="view === 'plain'" size="sm" :variant="wrap ? 'secondary' : 'ghost'" title="Wrap lines" @click="wrap = !wrap"><WrapText /></Btn>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        <Filter class="size-3.5 text-fg-subtle" />
                        <button
                            v-for="l in presentLevels"
                            :key="l"
                            type="button"
                            class="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium uppercase ring-1 ring-line transition-opacity"
                            :class="[LEVEL_CLASS[l], levels.has(l) ? '' : 'opacity-35 line-through']"
                            :title="`Toggle ${l}. Double-click to show only ${l}.`"
                            :aria-pressed="levels.has(l)"
                            @click="toggleLevel(l)"
                            @dblclick="toggleLevel(l, true)"
                        >
                            {{ l }} <span class="font-mono normal-case opacity-80">{{ levelCounts[l].toLocaleString() }}</span>
                        </button>
                        <button v-if="levels.size < LEVELS.length" type="button" class="cursor-pointer text-xs text-fg-subtle underline underline-offset-2 hover:text-fg" @click="levels = new Set(LEVELS)">Reset</button>
                        <span class="mx-1 h-4 w-px bg-line" />
                        <button type="button" class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-line" :class="jsonOnly ? 'bg-inverse text-inverse-fg' : 'text-fg-muted hover:bg-subtle'" :aria-pressed="jsonOnly" title="Only show entries that contain JSON objects or arrays" @click="jsonOnly = !jsonOnly"><Braces class="size-3.5" /> JSON only<span v-if="jsonOnly" class="font-mono opacity-80">{{ jsonCount.toLocaleString() }}</span></button>
                        <button v-if="view === 'table'" type="button" class="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-line" :class="expandAllJson ? 'bg-inverse text-inverse-fg' : 'text-fg-muted hover:bg-subtle'" :aria-pressed="expandAllJson" title="Show the parsed JSON under every row that has some" @click="expandAllJson = !expandAllJson">Expand JSON rows</button>
                        <label class="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-xs text-fg-muted" title="Parse string values that themselves contain JSON"><input v-model="decodeNested" type="checkbox" class="checkbox size-3.5" /> Decode nested JSON strings</label>
                    </div>
                    <p v-if="matcher.error" class="text-xs text-danger">{{ matcher.error }}</p>
                </div>

                <div v-if="timeline" class="border-b border-line px-3 pt-2 pb-1.5">
                    <div class="flex h-10 items-end gap-px" role="img" :aria-label="`Entries over time from ${fmtDate(timeline.min)} to ${fmtDate(timeline.max)}`">
                        <div v-for="(b, i) in timeline.buckets" :key="i" class="flex flex-1 flex-col-reverse" :title="`${b.err + b.warn + b.other} entries (${b.err} errors, ${b.warn} warnings)`" :style="{ height: `${((b.err + b.warn + b.other) / timeline.peak) * 100}%` }">
                            <div class="bg-fg-subtle/40" :style="{ flex: b.other }" />
                            <div class="bg-warn" :style="{ flex: b.warn }" />
                            <div class="bg-danger" :style="{ flex: b.err }" />
                        </div>
                    </div>
                    <div class="mt-1 flex justify-between text-[11px] text-fg-subtle">
                        <span>{{ fmtDate(timeline.min) }}</span><span>{{ fmtDate(timeline.max) }}</span>
                    </div>
                </div>

                <div class="grid min-h-0 grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_auto]">
                    <div ref="listEl" class="h-[34rem] overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" tabindex="0" aria-label="Log entries" @keydown="onKey">
                        <p v-if="!filtered.length" class="p-4 text-sm text-fg-subtle">No entries match the current filters.</p>

                        <table v-else-if="view === 'table'" class="w-full border-collapse text-left text-[13px]">
                            <thead class="sticky top-0 z-10 bg-surface text-xs text-fg-subtle shadow-[0_1px_0_var(--line)]">
                                <tr>
                                    <th class="w-px px-3 py-2 text-right font-medium">#</th>
                                    <th v-if="hasTime" class="w-px px-2 py-2 font-medium">Time</th>
                                    <th class="w-px px-2 py-2 font-medium">Level</th>
                                    <th v-if="hasSource" class="w-px px-2 py-2 font-medium">Source</th>
                                    <th class="px-2 py-2 font-medium">Message</th>
                                </tr>
                            </thead>
                            <tbody>
                                <template v-for="e in shown" :key="e.id">
                                <tr
                                    :data-id="e.id"
                                    class="cursor-pointer border-b border-line/60 align-top"
                                    :class="e.id === selectedId ? 'bg-accent-soft' : 'hover:bg-subtle'"
                                    :aria-selected="e.id === selectedId"
                                    @click="select(e)"
                                >
                                    <td class="px-3 py-1.5 text-right font-mono text-xs text-fg-subtle tabular-nums">{{ e.line }}</td>
                                    <td v-if="hasTime" class="px-2 py-1.5 font-mono text-xs whitespace-nowrap text-fg-muted">{{ shortTime(e.time) }}</td>
                                    <td class="px-2 py-1.5"><span class="rounded px-1.5 py-px text-[11px] font-semibold uppercase" :class="LEVEL_CLASS[e.level]">{{ e.level === "unknown" ? "—" : e.level }}</span></td>
                                    <td v-if="hasSource" class="max-w-48 truncate px-2 py-1.5 font-mono text-xs text-fg-muted" :title="e.source">{{ e.source }}</td>
                                    <td class="max-w-0 px-2 py-1.5 font-mono">
                                        <div class="flex items-center gap-1.5">
                                            <button
                                                v-if="hasJson(e)"
                                                type="button"
                                                class="inline-flex shrink-0 cursor-pointer items-center rounded px-1 text-[11px] font-semibold ring-1 ring-line"
                                                :class="isExpanded(e) ? 'bg-inverse text-inverse-fg' : 'text-fg-muted hover:bg-surface'"
                                                :aria-expanded="isExpanded(e)"
                                                title="Show parsed JSON"
                                                @click.stop="toggleExpand(e)"
                                            ><ChevronRight class="size-3 transition-transform" :class="isExpanded(e) && 'rotate-90'" />{ }</button>
                                            <div class="min-w-0 flex-1 truncate text-fg">
                                                <template v-for="(s, i) in segments(e.message || e.raw)" :key="i"><mark v-if="s.m" class="rounded-sm bg-warn-soft text-warn">{{ s.t }}</mark><template v-else>{{ s.t }}</template></template>
                                            </div>
                                        </div>
                                        <div v-if="e.extra" class="truncate text-xs text-fg-subtle">↳ {{ e.extra.split("\n").length }} more line{{ e.extra.split("\n").length === 1 ? "" : "s" }}: {{ e.extra.split("\n")[0].trim() }}</div>
                                    </td>
                                </tr>
                                <tr v-if="isExpanded(e)" class="border-b border-line/60 bg-subtle/40">
                                    <td :colspan="3 + (hasTime ? 1 : 0) + (hasSource ? 1 : 0)" class="px-3 py-2">
                                        <div class="grid gap-2" :class="jsonBlocks(e).length > 1 && 'md:grid-cols-2'">
                                            <LogJsonBlock v-for="(b, i) in jsonBlocks(e)" :key="i" :value="b.value" :label="b.label" :hint="b.kind === 'field' ? 'decoded field' : undefined" :decode="decodeNested" :depth="1" />
                                        </div>
                                    </td>
                                </tr>
                                </template>
                            </tbody>
                        </table>

                        <div v-else class="py-1 font-mono text-[13px] leading-relaxed">
                            <div
                                v-for="e in shown"
                                :key="e.id"
                                :data-id="e.id"
                                class="flex cursor-pointer border-l-2 hover:bg-subtle"
                                :class="[LEVEL_BAR[e.level], e.id === selectedId && 'bg-accent-soft']"
                                @click="select(e)"
                            >
                                <span class="w-14 shrink-0 pr-3 text-right text-xs leading-[inherit] text-fg-subtle tabular-nums select-none">{{ e.line }}</span>
                                <pre class="min-w-0 flex-1 pr-3" :class="[wrap ? 'break-all whitespace-pre-wrap' : 'whitespace-pre', (e.level === 'error' || e.level === 'fatal') ? 'text-danger' : e.level === 'warn' ? 'text-warn' : e.level === 'debug' || e.level === 'trace' ? 'text-fg-subtle' : 'text-fg']"><template v-for="(s, i) in segments(e.raw)" :key="i"><mark v-if="s.m" class="rounded-sm bg-warn-soft text-warn">{{ s.t }}</mark><template v-else>{{ s.t }}</template></template></pre>
                            </div>
                        </div>

                        <div v-if="filtered.length > limit" class="flex items-center justify-center gap-3 p-3 text-xs text-fg-subtle">
                            Showing {{ limit.toLocaleString() }} of {{ filtered.length.toLocaleString() }}
                            <Btn size="sm" @click="limit += PAGE * 4">Show more</Btn>
                        </div>
                    </div>

                    <aside v-if="selected" class="flex h-[34rem] flex-col border-t border-line xl:w-[30rem] xl:border-t-0 xl:border-l" aria-label="Entry details">
                        <div class="flex items-center gap-2 border-b border-line px-3 py-2">
                            <span class="rounded px-1.5 py-px text-[11px] font-semibold uppercase" :class="LEVEL_CLASS[selected.level]">{{ selected.level }}</span>
                            <span class="text-xs text-fg-subtle">Line {{ selected.line }}</span>
                            <span class="ml-auto flex items-center gap-0.5">
                                <Btn size="sm" variant="ghost" title="Previous (↑)" :disabled="selectedIndex <= 0" @click="step(-1)"><ChevronUp /></Btn>
                                <Btn size="sm" variant="ghost" title="Next (↓)" :disabled="selectedIndex >= filtered.length - 1" @click="step(1)"><ChevronDown /></Btn>
                                <CopyButton :text="selectedJson" label="JSON" />
                                <Btn size="sm" variant="ghost" title="Close (Esc)" @click="selectedId = null"><X /></Btn>
                            </span>
                        </div>
                        <div class="min-h-0 flex-1 space-y-4 overflow-auto p-3 text-[13px]">
                            <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                                <template v-if="selected.time"><dt class="text-fg-subtle">Time</dt><dd class="font-mono break-all">{{ selected.time }}</dd></template>
                                <template v-if="selected.source"><dt class="text-fg-subtle">Source</dt><dd class="font-mono break-all">{{ selected.source }}</dd></template>
                                <dt class="text-fg-subtle">Format</dt><dd>{{ selected.format }}</dd>
                            </dl>

                            <section v-if="selected.message">
                                <h4 class="mb-1 text-xs font-semibold text-fg-subtle uppercase">Message</h4>
                                <pre class="rounded-md bg-subtle p-2.5 font-mono text-[12.5px] break-words whitespace-pre-wrap text-fg">{{ selected.message }}</pre>
                            </section>

                            <section v-if="selected.extra">
                                <h4 class="mb-1 text-xs font-semibold text-fg-subtle uppercase">Continuation / stack trace</h4>
                                <pre class="max-h-64 overflow-auto rounded-md bg-subtle p-2.5 font-mono text-[12px] whitespace-pre text-fg">{{ selected.extra }}</pre>
                            </section>

                            <section v-if="breakdown.length">
                                <h4 class="mb-1 text-xs font-semibold text-fg-subtle uppercase">Line breakdown</h4>
                                <pre class="max-h-40 overflow-auto rounded-md bg-subtle p-2.5 font-mono text-[12px] break-all whitespace-pre-wrap text-fg"><template v-for="(p, i) in breakdown" :key="i"><button v-if="p.block !== undefined" type="button" class="cursor-pointer rounded-sm bg-info-soft text-left text-info ring-1 ring-info/30 hover:ring-info" :title="`Jump to ${selectedBlocks[p.block].label}`" @click="focusBlock(p.block)">{{ p.t }}</button><template v-else>{{ p.t }}</template></template></pre>
                            </section>

                            <section v-if="selectedBlocks.length">
                                <h4 class="mb-1 text-xs font-semibold text-fg-subtle uppercase">Structured data <span class="font-normal normal-case">({{ selectedBlocks.length }})</span></h4>
                                <div class="space-y-2">
                                    <div v-for="(b, i) in selectedBlocks" :key="`${selected.id}-${i}`" ref="blockEls">
                                        <LogJsonBlock :value="b.value" :label="b.label" :hint="b.kind === 'field' ? 'decoded field' : b.kind === 'embedded' ? `chars ${b.start! + 1}–${b.end}` : undefined" :decode="decodeNested" />
                                    </div>
                                </div>
                            </section>

                            <section v-if="selectedFields.length">
                                <h4 class="mb-1 text-xs font-semibold text-fg-subtle uppercase">Fields</h4>
                                <table class="w-full border-collapse text-[12.5px]">
                                    <tbody>
                                        <tr v-for="[k, v] in selectedFields" :key="k" class="group border-b border-line/60 align-top">
                                            <td class="py-1 pr-3 font-mono whitespace-nowrap text-fg-muted">{{ k }}</td>
                                            <td class="py-1 font-mono break-all whitespace-pre-wrap text-fg">{{ v }}</td>
                                            <td class="w-px py-0.5 pl-1">
                                                <button type="button" class="cursor-pointer rounded p-1 text-fg-subtle opacity-0 group-hover:opacity-100 hover:bg-subtle hover:text-fg focus:opacity-100" :title="`Filter lines containing “${v}”`" @click="filterBy(v)"><Filter class="size-3.5" /></button>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </section>

                            <section>
                                <div class="mb-1 flex items-center justify-between">
                                    <h4 class="text-xs font-semibold text-fg-subtle uppercase">Raw</h4>
                                    <CopyButton :text="selected.raw" />
                                </div>
                                <pre class="max-h-64 overflow-auto rounded-md bg-subtle p-2.5 font-mono text-[12px] whitespace-pre text-fg">{{ selected.raw }}</pre>
                            </section>
                        </div>
                    </aside>
                </div>
                <p class="border-t border-line px-3 py-1.5 text-[11px] text-fg-subtle">Click a row for details. <span class="kbd">↑</span> <span class="kbd">↓</span> move, <span class="kbd">Esc</span> closes. Double-click a level to show only that level.</p>
            </Panel>
        </template>
        <Notice v-else-if="text.trim()" type="info">Parsing…</Notice>
    </ToolPage>
</template>
