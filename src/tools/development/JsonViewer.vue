<script setup lang="ts">
import { useHandoff } from "@/composables/handoff";
import { computed, provide, reactive, ref, shallowRef, watch } from "vue";
import { refDebounced } from "@vueuse/core";
import { ChevronsDownUp, ChevronsUpDown, ClipboardPaste, Download, FileUp, Globe, Search, Sparkles, X } from "lucide-vue-next";
import { Btn, CodeArea, CopyButton, Notice, Panel, Tabs, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import JsonTreeNode from "./JsonTreeNode.vue";
import { TREE_KEY, containerPaths, search, stats } from "./jsonTree";

const SAMPLE = JSON.stringify(
    {
        id: 42,
        name: "Ada Lovelace",
        active: true,
        manager: null,
        homepage: "https://example.com/ada",
        tags: ["math", "engines", "poetry"],
        address: { street: "12 St James's Square", city: "London", geo: { lat: 51.5074, lng: -0.1357 } },
        projects: [
            { title: "Analytical Engine notes", year: 1843, published: true },
            { title: "Bernoulli numbers", year: 1843, published: true },
        ],
    },
    null,
    2,
);

type Source = "paste" | "file" | "url";
const source = ref<Source>("paste");
const text = ref(SAMPLE);
const origin = ref("Sample");

// ---------- Parsing ----------
interface Parsed { value?: unknown; error?: string; ndjson?: boolean }
const parsed = computed<Parsed>(() => {
    const t = text.value.replace(/^﻿/, "");
    if (!t.trim()) return {};
    try {
        return { value: JSON.parse(t) };
    } catch (e) {
        // Fall back to JSON Lines / NDJSON: one JSON value per non-empty line.
        const lines = t.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length > 1) {
            try {
                return { value: lines.map((l) => JSON.parse(l)), ndjson: true };
            } catch {
                /* report the original error */
            }
        }
        return { error: (e as Error).message };
    }
});
const doc = computed(() => parsed.value.value);
const info = computed(() => (doc.value === undefined ? null : stats(doc.value)));
const bytes = computed(() => new Blob([text.value]).size);
const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);

// ---------- File ----------
const dragging = ref(false);
async function loadFile(f?: File | null) {
    if (!f) return;
    text.value = await f.text();
    origin.value = f.name;
    source.value = "file";
    fetchError.value = "";
}
function onDrop(e: DragEvent) {
    dragging.value = false;
    loadFile(e.dataTransfer?.files?.[0]);
}

// ---------- URL ----------
const url = ref("https://jsonplaceholder.typicode.com/users");
const loading = ref(false);
const fetchError = ref("");
let controller: AbortController | null = null;

/** Turns github.com/…/blob/… and gist page links into their raw-content URLs. */
function normalizeUrl(raw: string): string {
    const s = raw.trim();
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s);
    if (u.protocol === "data:") return u.toString();
    if (!/^https?:$/.test(u.protocol)) throw new Error("Only http, https and data: URLs can be loaded.");
    if (u.hostname === "github.com") {
        const m = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
        if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`;
    }
    if (u.hostname === "gist.github.com" && !u.pathname.endsWith("/raw")) return `${u.origin}${u.pathname.replace(/\/$/, "")}/raw`;
    return u.toString();
}

async function loadUrl() {
    if (loading.value) return controller?.abort();
    fetchError.value = "";
    let target: string;
    try {
        target = normalizeUrl(url.value);
    } catch (e) {
        fetchError.value = e instanceof TypeError ? "That is not a valid URL." : (e as Error).message;
        return;
    }
    loading.value = true;
    controller = new AbortController();
    try {
        const r = await fetch(target, { signal: controller.signal, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", headers: target.startsWith("data:") ? undefined : { Accept: "application/json, text/plain;q=0.9, */*;q=0.5" } });
        if (!r.ok) throw new Error(`HTTP ${r.status} ${r.statusText}`.trim());
        text.value = await r.text();
        origin.value = target.startsWith("data:") ? "data: URL" : new URL(target).host + new URL(target).pathname;
    } catch (e) {
        const err = e as Error;
        fetchError.value =
            err.name === "AbortError"
                ? "Request cancelled."
                : /^HTTP /.test(err.message)
                  ? `The server answered ${err.message}.`
                  : `Could not load the URL: ${err.message}. In a browser this usually means the server does not allow cross-origin requests (CORS) or the host is unreachable. Download the file and open it from disk instead.`;
    } finally {
        loading.value = false;
        controller = null;
    }
}

async function paste() {
    const clip = (await readClipboard()).trim();
    // A pasted link is loaded rather than parsed.
    if (/^https?:\/\/\S+$/.test(clip)) {
        url.value = clip;
        source.value = "url";
        return loadUrl();
    }
    text.value = clip;
    origin.value = "Clipboard";
    source.value = "paste";
}

// ---------- Tree state ----------
const view = ref<"tree" | "raw">("tree");
const open = reactive(new Set<string>());
const selected = ref("");
const selectedValue = shallowRef<unknown>(undefined);
const query = ref("");
const debounced = refDebounced(query, 200);
const found = computed(() => (debounced.value.trim() && doc.value !== undefined ? search(doc.value, debounced.value.trim()) : { matches: new Set<string>(), ancestors: new Set<string>() }));
const activeQuery = computed(() => debounced.value.trim());

function expandTo(depth: number) {
    open.clear();
    if (doc.value !== undefined) for (const p of containerPaths(doc.value, depth)) open.add(p);
}
watch(doc, () => {
    expandTo(1);
    selected.value = "";
    selectedValue.value = undefined;
}, { immediate: true });

provide(TREE_KEY, {
    open,
    toggle: (p) => (open.has(p) ? open.delete(p) : open.add(p)),
    query: activeQuery,
    matches: computed(() => found.value.matches),
    ancestors: computed(() => found.value.ancestors),
    visible: (p) => found.value.matches.has(p) || found.value.ancestors.has(p),
    selected,
    select: (p, v) => {
        selected.value = p;
        selectedValue.value = v;
    },
});

const selectedText = computed(() => (selectedValue.value === undefined ? "" : JSON.stringify(selectedValue.value, null, 2)));
const pretty = computed(() => (doc.value === undefined ? "" : JSON.stringify(doc.value, null, 2)));

function download() {
    const blob = new Blob([pretty.value], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = origin.value.toLowerCase().endsWith(".json") ? origin.value.split("/").pop()! : "data.json";
    a.click();
    URL.revokeObjectURL(a.href);
}

// Input sent from the chat assistant: JSON text, or a URL to load.
useHandoff<{ input?: string; url?: string }>("json-viewer", (p) => {
    const link = p.url ?? (p.input && /^https?:\/\/\S+$/.test(p.input.trim()) ? p.input.trim() : "");
    if (link) {
        url.value = link;
        source.value = "url";
        loadUrl();
    } else if (p.input != null) {
        text.value = p.input;
        origin.value = "Chat";
        source.value = "paste";
    }
});
</script>

<template>
    <ToolPage>
        <Panel title="Source">
            <template #actions>
                <Tabs v-model="source" size="sm" :options="[{ value: 'paste', label: 'Paste' }, { value: 'file', label: 'File' }, { value: 'url', label: 'URL' }]" />
            </template>

            <div v-if="source === 'paste'" class="flex flex-col gap-3">
                <CodeArea language="json" v-model="text" :wrap="false" height="12rem" :invalid="!!parsed.error" placeholder="Paste JSON or JSON Lines here…" @update:model-value="origin = 'Pasted'" />
                <div class="flex flex-wrap gap-2">
                    <Btn size="sm" @click="paste"><ClipboardPaste /> Paste from clipboard</Btn>
                    <Btn size="sm" variant="ghost" @click="text = SAMPLE; origin = 'Sample'"><Sparkles /> Sample</Btn>
                    <Btn size="sm" variant="ghost" :disabled="!text" @click="text = ''"><X /> Clear</Btn>
                </div>
            </div>

            <label
                v-else-if="source === 'file'"
                class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors"
                :class="dragging ? 'border-ring bg-subtle' : 'border-line hover:bg-subtle'"
                @dragover.prevent="dragging = true"
                @dragleave.prevent="dragging = false"
                @drop.prevent="onDrop"
            >
                <FileUp class="size-7 text-fg-subtle" />
                <span class="text-sm font-medium text-fg">Drop a .json file here, or click to choose one</span>
                <span class="text-xs text-fg-subtle">JSON, JSON Lines and NDJSON. The file stays on your device.</span>
                <input type="file" class="hidden" accept=".json,.jsonl,.ndjson,.geojson,.map,.txt,application/json" @change="loadFile(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
            </label>

            <form v-else class="flex flex-col gap-2 sm:flex-row" @submit.prevent="loadUrl">
                <input v-model="url" class="input font-mono" spellcheck="false" placeholder="https://api.example.com/data.json" aria-label="JSON URL" />
                <Btn type="submit" variant="primary"><Globe /> {{ loading ? "Cancel" : "Load" }}</Btn>
            </form>
            <p v-if="source === 'url'" class="mt-2 text-xs text-fg-subtle">GitHub file and Gist links are fetched as raw content. The server must allow cross-origin requests.</p>

            <Notice v-if="fetchError" type="error" class="mt-3">{{ fetchError }}</Notice>
        </Panel>

        <Notice v-if="parsed.error" type="error">Invalid JSON from {{ origin }}: {{ parsed.error }}</Notice>

        <div v-if="doc !== undefined" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <Panel flush>
                <template #title>
                    <span class="flex flex-wrap items-baseline gap-x-2">
                        <span class="max-w-[16rem] truncate">{{ origin }}</span>
                        <span class="text-xs font-normal text-fg-subtle">{{ fmtSize(bytes) }} · {{ info?.nodes.toLocaleString() }} nodes · depth {{ info?.depth }}<template v-if="parsed.ndjson"> · JSON Lines</template></span>
                    </span>
                </template>
                <template #actions>
                    <Tabs v-model="view" size="sm" :options="[{ value: 'tree', label: 'Tree' }, { value: 'raw', label: 'Raw' }]" />
                    <CopyButton :text="pretty" />
                    <Btn size="sm" variant="ghost" title="Download formatted JSON" @click="download"><Download /></Btn>
                </template>

                <template v-if="view === 'tree'">
                    <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
                        <div class="relative min-w-40 flex-1">
                            <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
                            <input v-model="query" class="input h-8 py-0 pl-8" placeholder="Search keys and values" aria-label="Search keys and values" />
                        </div>
                        <span v-if="activeQuery" class="text-xs text-fg-subtle">{{ found.matches.size }} match{{ found.matches.size === 1 ? "" : "es" }}</span>
                        <Btn size="sm" variant="ghost" :disabled="!!activeQuery" @click="expandTo(Infinity)"><ChevronsUpDown /> Expand all</Btn>
                        <Btn size="sm" variant="ghost" :disabled="!!activeQuery" @click="expandTo(0)"><ChevronsDownUp /> Collapse</Btn>
                    </div>
                    <div class="h-[32rem] overflow-auto p-2" role="tree" aria-label="JSON tree">
                        <p v-if="activeQuery && !found.matches.size" class="p-3 text-sm text-fg-subtle">No keys or values contain “{{ activeQuery }}”.</p>
                        <JsonTreeNode v-else :value="doc" path="$" :depth="0" />
                    </div>
                </template>
                <CodeArea v-else language="json" :model-value="pretty" readonly :wrap="false" height="34.6rem" />
            </Panel>

            <Panel title="Selection" flush>
                <template #actions>
                    <CopyButton v-if="selected" :text="selectedText" />
                </template>
                <div v-if="selected" class="flex min-h-0 flex-1 flex-col">
                    <div class="flex items-start gap-2 border-b border-line px-4 py-2.5">
                        <code class="code min-w-0 flex-1 break-all">{{ selected }}</code>
                        <CopyButton :text="selected" />
                    </div>
                    <CodeArea language="json" :model-value="selectedText" readonly :wrap="true" height="29rem" />
                </div>
                <p v-else class="p-4 text-sm text-fg-subtle">Click any node in the tree to see its path and value.</p>
            </Panel>
        </div>
    </ToolPage>
</template>
