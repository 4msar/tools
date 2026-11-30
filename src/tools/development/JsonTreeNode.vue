<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { ChevronRight } from "lucide-vue-next";
import { TREE_KEY, childPath, type TreeCtx } from "./jsonTree";

const props = defineProps<{ name?: string | number; value: unknown; path: string; depth: number; last?: boolean }>();
const ctx = inject(TREE_KEY) as TreeCtx;

const PAGE = 200;
const limit = ref(PAGE);

const isArr = computed(() => Array.isArray(props.value));
const isObj = computed(() => props.value !== null && typeof props.value === "object");
const entries = computed<[string | number, unknown][]>(() => {
    if (!isObj.value) return [];
    return isArr.value ? (props.value as unknown[]).map((v, i) => [i, v]) : Object.entries(props.value as object);
});
const filtering = computed(() => !!ctx.query.value);
const visibleEntries = computed(() => {
    const list = filtering.value ? entries.value.filter(([k]) => ctx.visible(childPath(props.path, k))) : entries.value;
    return list.slice(0, limit.value);
});
const hidden = computed(() => (filtering.value ? 0 : entries.value.length - limit.value));
const open = computed(() => (filtering.value ? ctx.ancestors.value.has(props.path) : ctx.open.has(props.path)));
const isMatch = computed(() => ctx.matches.value.has(props.path));
const selected = computed(() => ctx.selected.value === props.path);

const preview = computed(() => {
    const n = entries.value.length;
    return isArr.value ? `[${n} item${n === 1 ? "" : "s"}]` : `{${n} key${n === 1 ? "" : "s"}}`;
});

const valueClass = computed(() => {
    const v = props.value;
    if (v === null) return "text-fg-subtle italic";
    switch (typeof v) {
        case "string": return "text-accent-strong dark:text-accent";
        case "number": return "text-info";
        case "boolean": return "text-warn";
        default: return "";
    }
});
const display = computed(() => (typeof props.value === "string" ? JSON.stringify(props.value) : String(props.value)));
const isUrl = computed(() => typeof props.value === "string" && /^https?:\/\/\S+$/.test(props.value));

function onRow() {
    ctx.select(props.path, props.value);
    if (isObj.value && !filtering.value) ctx.toggle(props.path);
}
</script>

<template>
    <div role="treeitem" :aria-expanded="isObj ? open : undefined">
        <div
            class="group flex cursor-pointer items-start gap-1 rounded py-px pr-2 font-mono text-[13px] leading-6 hover:bg-subtle"
            :class="[selected ? 'bg-subtle ring-1 ring-line ring-inset' : '', isMatch ? 'bg-warn-soft' : '']"
            :style="{ paddingLeft: `${depth * 16 + 4}px` }"
            @click="onRow"
        >
            <ChevronRight v-if="isObj && entries.length" class="mt-1 size-4 shrink-0 text-fg-subtle transition-transform duration-150" :class="open ? 'rotate-90' : ''" />
            <span v-else class="w-4 shrink-0" />
            <span v-if="name !== undefined" class="shrink-0" :class="typeof name === 'number' ? 'text-fg-subtle' : 'text-fg'">{{ typeof name === "number" ? name : JSON.stringify(name) }}<span class="text-fg-subtle">:</span></span>
            <span v-if="isObj" class="text-fg-subtle">{{ open && entries.length ? (isArr ? "[" : "{") : preview }}</span>
            <a v-else-if="isUrl" :href="value as string" target="_blank" rel="noopener noreferrer" class="min-w-0 break-all underline decoration-dotted underline-offset-2" :class="valueClass" @click.stop>{{ display }}</a>
            <span v-else class="min-w-0 break-all" :class="valueClass">{{ display }}</span>
        </div>
        <template v-if="isObj && open && entries.length">
            <div role="group">
                <JsonTreeNode v-for="[k, v] in visibleEntries" :key="k" :name="k" :value="v" :path="childPath(path, k)" :depth="depth + 1" />
            </div>
            <button
                v-if="hidden > 0"
                type="button"
                class="ml-1 cursor-pointer py-0.5 font-mono text-xs text-fg-subtle hover:text-fg"
                :style="{ paddingLeft: `${(depth + 1) * 16 + 24}px` }"
                @click="limit += PAGE"
            >… show {{ Math.min(PAGE, hidden) }} more of {{ hidden }}</button>
            <div class="font-mono text-[13px] leading-6 text-fg-subtle" :style="{ paddingLeft: `${depth * 16 + 24}px` }">{{ isArr ? "]" : "}" }}</div>
        </template>
    </div>
</template>
