<script setup lang="ts">
import { computed, ref } from "vue";
import { ArrowLeftRight, FileUp, Sparkles } from "lucide-vue-next";
import { Btn, CodeArea, CopyButton, Notice, Panel, ToolPage } from "@/components/ui";
import { useHandoff } from "@/composables/handoff";
import { detectFormat, parseFile, placeholders, unflatten, type FileFormat } from "./i18nFiles";

const SAMPLE_A = `{
  "app": { "title": "My App", "greeting": "Hello, {name}!" },
  "cart": {
    "items": "{count, plural, one {# item} other {# items}}",
    "total": "Total: %s",
    "checkout": "Checkout"
  },
  "errors": { "required": "This field is required", "email": "Enter a valid email" }
}`;
const SAMPLE_B = `{
  "app": { "title": "Meine App", "greeting": "Hallo, {nombre}!" },
  "cart": {
    "items": "{count, plural, one {# Artikel} other {# Artikel}}",
    "total": "Summe:",
    "checkout": "Checkout"
  },
  "errors": { "required": "" },
  "legacy": { "banner": "Alter Text" }
}`;

const left = ref(SAMPLE_A);
const right = ref(SAMPLE_B);
type Fmt = "auto" | FileFormat;
const leftFmt = ref<Fmt>("auto");
const rightFmt = ref<Fmt>("auto");
const flagSame = ref(true);

function parse(src: string, fmt: Fmt) {
    const f = fmt === "auto" ? detectFormat(src) : fmt;
    try {
        return { map: parseFile(src, f), format: f, error: "" };
    } catch (e) {
        return { map: new Map<string, string>(), format: f, error: e instanceof Error ? e.message : String(e) };
    }
}
const A = computed(() => parse(left.value, leftFmt.value));
const B = computed(() => parse(right.value, rightFmt.value));

const report = computed(() => {
    const a = A.value.map, b = B.value.map;
    const missing: string[] = [], extra: string[] = [], empty: string[] = [], same: string[] = [];
    const ph: { key: string; source: string[]; target: string[] }[] = [];
    for (const [k, v] of a) {
        if (!b.has(k)) {
            missing.push(k);
            continue;
        }
        const t = b.get(k)!;
        if (!t.trim()) {
            if (v.trim()) empty.push(k);
            continue;
        }
        if (flagSame.value && t === v && /\p{L}{3,}/u.test(v)) same.push(k);
        const ps = placeholders(v), pt = placeholders(t);
        if (ps.join("\u0000") !== pt.join("\u0000")) ph.push({ key: k, source: ps, target: pt });
    }
    for (const k of b.keys()) if (!a.has(k)) extra.push(k);
    const translated = a.size - missing.length - empty.length;
    return { missing, extra, empty, same, ph, total: a.size, pct: a.size ? Math.round((translated / a.size) * 100) : 100 };
});

const view = ref<"missing" | "empty" | "placeholders" | "extra" | "same">("missing");

const patched = computed(() => {
    const merged = new Map(B.value.map);
    for (const k of report.value.missing) merged.set(k, A.value.map.get(k)!);
    for (const k of report.value.extra) merged.delete(k);
    const ordered = [...A.value.map.keys()].filter((k) => merged.has(k)).map((k) => [k, merged.get(k)!] as [string, string]);
    return JSON.stringify(unflatten(ordered), null, 2);
});

const listText = computed(() => {
    const r = report.value;
    if (view.value === "placeholders") return r.ph.map((p) => `${p.key}: source ${p.source.join(" ") || "(none)"} · target ${p.target.join(" ") || "(none)"}`).join("\n");
    return r[view.value].join("\n");
});

const sides = computed(() => [
    { id: "l" as const, title: "Source (reference)", text: left, fmt: leftFmt, parsed: A.value, placeholder: "Paste the reference locale file…" },
    { id: "r" as const, title: "Translation", text: right, fmt: rightFmt, parsed: B.value, placeholder: "Paste the translated file…" },
]);

function swap() {
    [left.value, right.value] = [right.value, left.value];
    [leftFmt.value, rightFmt.value] = [rightFmt.value, leftFmt.value];
}

async function load(side: "l" | "r", e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const text = await f.text();
    if (side === "l") left.value = text;
    else right.value = text;
    (e.target as HTMLInputElement).value = "";
}

const FMTS = [{ value: "auto", label: "Auto" }, { value: "json", label: "JSON" }, { value: "yaml", label: "YAML" }, { value: "properties", label: ".properties" }, { value: "po", label: ".po" }];

useHandoff<{ left?: string; right?: string }>("i18n-diff", (p) => {
    if (p.left != null) left.value = p.left;
    if (p.right != null) right.value = p.right;
});
</script>

<template>
    <ToolPage>
        <template #actions>
            <label class="flex items-center gap-2 text-sm"><input v-model="flagSame" type="checkbox" class="checkbox" /> Flag untranslated (same as source)</label>
            <Btn size="sm" variant="ghost" @click="swap"><ArrowLeftRight /> Swap</Btn>
            <Btn size="sm" variant="ghost" @click="(left = SAMPLE_A), (right = SAMPLE_B)"><Sparkles /> Sample</Btn>
        </template>

        <div class="grid gap-4 lg:grid-cols-2">
            <Panel v-for="s in sides" :key="s.id" flush>
                <template #title>{{ s.title }} <span class="chip ml-1">{{ s.parsed.map.size }} keys</span></template>
                <template #actions>
                    <select v-model="s.fmt.value" class="select !h-8 !w-auto !py-0 text-xs">
                        <option v-for="f in FMTS" :key="f.value" :value="f.value">{{ f.label }}{{ f.value === "auto" ? ` (${s.parsed.format})` : "" }}</option>
                    </select>
                    <label class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted hover:bg-subtle hover:text-fg">
                        <FileUp class="size-4" /> Open
                        <input type="file" accept=".json,.yaml,.yml,.properties,.po,.pot,.txt" class="hidden" @change="load(s.id, $event)" />
                    </label>
                </template>
                <CodeArea v-model="s.text.value" height="18rem" :wrap="false" :invalid="!!s.parsed.error" :placeholder="s.placeholder" />
                <div v-if="s.parsed.error" class="border-t border-line px-4 py-2 text-xs text-danger">{{ s.parsed.error }}</div>
            </Panel>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div class="rounded-xl border border-line bg-surface p-3">
                <div class="text-xs text-muted">Complete</div>
                <div class="text-2xl font-semibold">{{ report.pct }}%</div>
            </div>
            <button
                v-for="[k, label, n, color] in ([
                    ['missing', 'Missing', report.missing.length, 'text-danger'],
                    ['empty', 'Empty', report.empty.length, 'text-warn'],
                    ['placeholders', 'Placeholder issues', report.ph.length, 'text-warn'],
                    ['extra', 'Extra (unused)', report.extra.length, 'text-info'],
                    ['same', 'Same as source', report.same.length, 'text-muted'],
                ] as const)"
                :key="k"
                type="button"
                class="rounded-xl border bg-surface p-3 text-left transition-colors hover:bg-subtle"
                :class="view === k ? 'border-accent' : 'border-line'"
                @click="view = k"
            >
                <div class="text-xs text-muted">{{ label }}</div>
                <div class="text-2xl font-semibold" :class="n ? color : 'text-fg'">{{ n }}</div>
            </button>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
            <Panel flush>
                <template #title>{{ { missing: "Missing in translation", empty: "Empty values", placeholders: "Placeholder mismatches", extra: "Only in translation", same: "Identical to source" }[view] }}</template>
                <template #actions><CopyButton :text="listText" /></template>
                <div class="max-h-[22rem] overflow-auto">
                    <ul v-if="view !== 'placeholders'" class="divide-y divide-line text-sm">
                        <li v-for="k in report[view]" :key="k" class="px-4 py-1.5">
                            <div class="font-mono text-[13px]">{{ k }}</div>
                            <div v-if="A.map.get(k) || B.map.get(k)" class="truncate text-xs text-muted">{{ view === "extra" ? B.map.get(k) : A.map.get(k) }}</div>
                        </li>
                    </ul>
                    <ul v-else class="divide-y divide-line text-sm">
                        <li v-for="p in report.ph" :key="p.key" class="space-y-1 px-4 py-2">
                            <div class="font-mono text-[13px]">{{ p.key }}</div>
                            <div class="flex flex-wrap gap-1 text-xs">
                                <span class="text-muted">source</span>
                                <span v-for="x in p.source" :key="x" class="code" :class="p.target.includes(x) ? '' : '!text-danger'">{{ x }}</span>
                                <span v-if="!p.source.length" class="text-muted">none</span>
                                <span class="ml-2 text-muted">target</span>
                                <span v-for="x in p.target" :key="x" class="code" :class="p.source.includes(x) ? '' : '!text-warn'">{{ x }}</span>
                                <span v-if="!p.target.length" class="text-muted">none</span>
                            </div>
                        </li>
                    </ul>
                    <div v-if="!(view === 'placeholders' ? report.ph.length : report[view].length)" class="px-4 py-8 text-center text-sm text-muted">Nothing here.</div>
                </div>
            </Panel>
            <Panel flush>
                <template #title>Patched translation (JSON)</template>
                <template #actions><CopyButton :text="patched" /></template>
                <CodeArea :model-value="patched" readonly height="22rem" :wrap="false" language="json" />
                <div class="border-t border-line px-4 py-2 text-xs text-muted">Source order, missing keys filled with the source text, extra keys removed.</div>
            </Panel>
        </div>
        <Notice v-if="A.format === 'po' || B.format === 'po'">For .po files the key is the msgid (with msgctxt when present); plural forms appear as <span class="code">key[n]</span>.</Notice>
    </ToolPage>
</template>
