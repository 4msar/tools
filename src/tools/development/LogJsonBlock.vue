<script setup lang="ts">
import { computed, provide, reactive, ref, shallowRef, watch } from "vue";
import { ChevronsDownUp, ChevronsUpDown } from "lucide-vue-next";
import { Btn, CopyButton, Tabs } from "@/components/ui";
import JsonTreeNode from "./JsonTreeNode.vue";
import { TREE_KEY, containerPaths, stats } from "./jsonTree";
import { deepDecode } from "./logParse";

const props = withDefaults(defineProps<{ value: unknown; label: string; hint?: string; decode?: boolean; depth?: number }>(), { depth: 2 });

const view = ref<"tree" | "pretty">("tree");
const doc = computed(() => (props.decode ? deepDecode(props.value) : props.value));
const info = computed(() => stats(doc.value));
const pretty = computed(() => JSON.stringify(doc.value, null, 2));
const summary = computed(() => {
    const v = doc.value;
    if (Array.isArray(v)) return `array · ${v.length} item${v.length === 1 ? "" : "s"}`;
    const n = v && typeof v === "object" ? Object.keys(v).length : 0;
    return `object · ${n} key${n === 1 ? "" : "s"}`;
});

const open = reactive(new Set<string>());
const selected = ref("");
const selectedValue = shallowRef<unknown>(undefined);
function expandTo(d: number) {
    open.clear();
    for (const p of containerPaths(doc.value, d)) open.add(p);
}
watch(doc, () => {
    expandTo(props.depth);
    selected.value = "";
}, { immediate: true });

const empty = computed(() => new Set<string>());
provide(TREE_KEY, {
    open,
    toggle: (p) => (open.has(p) ? open.delete(p) : open.add(p)),
    query: ref(""),
    matches: empty,
    ancestors: empty,
    visible: () => true,
    selected,
    select: (p, v) => {
        selected.value = p;
        selectedValue.value = v;
    },
});
const selectedText = computed(() => (selectedValue.value === undefined ? "" : typeof selectedValue.value === "string" ? selectedValue.value : JSON.stringify(selectedValue.value, null, 2)));
</script>

<template>
    <div class="overflow-hidden rounded-lg border border-line bg-surface">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-subtle/60 px-2.5 py-1.5">
            <span class="font-mono text-xs font-semibold text-fg">{{ label }}</span>
            <span class="text-[11px] text-fg-subtle">{{ summary }} · depth {{ info.depth }}<template v-if="hint"> · {{ hint }}</template></span>
            <span class="ml-auto flex items-center gap-0.5">
                <Tabs v-model="view" size="sm" :options="[{ value: 'tree', label: 'Tree' }, { value: 'pretty', label: 'JSON' }]" />
                <template v-if="view === 'tree'">
                    <Btn size="sm" variant="ghost" title="Expand all" @click="expandTo(Infinity)"><ChevronsUpDown /></Btn>
                    <Btn size="sm" variant="ghost" title="Collapse" @click="expandTo(0)"><ChevronsDownUp /></Btn>
                </template>
                <CopyButton :text="pretty" icon-only />
            </span>
        </div>
        <div v-if="view === 'tree'" class="max-h-80 overflow-auto p-1" role="tree" :aria-label="label">
            <JsonTreeNode :value="doc" path="$" :depth="0" />
        </div>
        <pre v-else class="max-h-80 overflow-auto p-2.5 font-mono text-[12px] whitespace-pre text-fg">{{ pretty }}</pre>
        <div v-if="view === 'tree' && selected" class="flex items-center gap-2 border-t border-line px-2.5 py-1">
            <code class="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-muted" :title="selected">{{ selected }}</code>
            <CopyButton :text="selected" label="Path" />
            <CopyButton :text="selectedText" label="Value" />
        </div>
    </div>
</template>
