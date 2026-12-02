<script setup lang="ts">
import { computed, ref } from "vue";
import { ClipboardPaste, Sparkles, Trash2 } from "lucide-vue-next";
import { Btn, CodeArea, Notice, Panel, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import { useHandoff } from "@/composables/handoff";
import { analyze, easeLabel } from "./readability";
import { detectOffline } from "./detect";

const SAMPLE = `Good writing is clear writing. Short sentences help readers follow your point, and familiar words keep them moving.

When a sentence keeps adding clauses, qualifications, and asides that each seem reasonable on their own but together force the reader to hold several ideas in mind before the main verb finally arrives, comprehension drops sharply and people start skimming.

Break long sentences up. Prefer the active voice. Cut words that add nothing.`;

const text = ref(SAMPLE);
const s = computed(() => analyze(text.value));
const lang = computed(() => (text.value.trim().length > 40 ? detectOffline(text.value, 1)[0] : undefined));
const fre = computed(() => s.value.scores.find((x) => x.key === "fre")?.value ?? 0);
const grade = computed(() => {
    const g = s.value.scores.filter((x) => x.key !== "fre").map((x) => x.value);
    return g.length ? Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 10) / 10 : 0;
});
const fmtTime = (min: number) => (min < 1 ? `${Math.max(1, Math.round(min * 60))} sec` : `${Math.floor(min)} min ${Math.round((min % 1) * 60)} sec`);

const tiles = computed(() => [
    ["Words", s.value.words.toLocaleString()],
    ["Sentences", s.value.sentences.toLocaleString()],
    ["Paragraphs", s.value.paragraphs.toLocaleString()],
    ["Characters", s.value.chars.toLocaleString()],
    ["Syllables", s.value.syllables.toLocaleString()],
    ["Words / sentence", s.value.sentences ? (s.value.words / s.value.sentences).toFixed(1) : "0"],
    ["Complex words", s.value.words ? `${Math.round((s.value.complex / s.value.words) * 100)}%` : "0%"],
    ["Unique words", s.value.words ? `${Math.round((s.value.unique / s.value.words) * 100)}%` : "0%"],
    ["Reading time", fmtTime(s.value.readMin)],
    ["Speaking time", fmtTime(s.value.speakMin)],
]);

async function paste() {
    text.value = await readClipboard();
}

useHandoff<{ input?: string }>("readability", (p) => {
    if (p.input != null) text.value = p.input;
});
</script>

<template>
    <ToolPage>
        <Panel title="Text" flush>
            <template #actions>
                <Btn size="sm" variant="ghost" @click="text = SAMPLE"><Sparkles /> Sample</Btn>
                <Btn size="sm" variant="ghost" @click="paste"><ClipboardPaste /> Paste</Btn>
                <Btn size="sm" variant="ghost" :disabled="!text" @click="text = ''"><Trash2 /> Clear</Btn>
            </template>
            <CodeArea v-model="text" height="14rem" placeholder="Paste an article, email or documentation page…" />
        </Panel>

        <Notice v-if="lang && lang.code !== 'en'" type="warning">This looks like {{ lang.name }}. The readability formulas are calibrated for English; counts and times are still accurate.</Notice>

        <div v-if="s.words" class="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <div class="flex flex-col justify-center rounded-2xl border border-line bg-surface p-5">
                <div class="text-xs text-muted">Flesch Reading Ease</div>
                <div class="font-display text-5xl font-semibold tabular-nums">{{ fre }}</div>
                <div class="mt-1 text-lg">{{ easeLabel(fre) }}</div>
                <div class="mt-3 h-2 overflow-hidden rounded-full bg-subtle"><div class="h-full rounded-full bg-accent" :style="{ width: `${Math.max(0, Math.min(100, fre))}%` }" /></div>
                <div class="mt-3 text-sm text-muted">Average grade level: <span class="font-medium text-fg">{{ grade }}</span></div>
            </div>
            <Panel title="Scores" flush>
                <ul class="divide-y divide-line">
                    <li v-for="x in s.scores" :key="x.key" class="flex items-center gap-3 px-4 py-2">
                        <div class="min-w-0 flex-1">
                            <div class="text-sm">{{ x.name }}</div>
                            <div class="text-xs text-muted">{{ x.hint }}</div>
                        </div>
                        <div class="font-mono text-lg tabular-nums">{{ x.value }}</div>
                    </li>
                </ul>
            </Panel>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div v-for="[k, v] in tiles" :key="k" class="rounded-xl border border-line bg-surface p-3">
                <div class="text-xs text-muted">{{ k }}</div>
                <div class="text-xl font-semibold tabular-nums">{{ v }}</div>
            </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
            <Panel flush>
                <template #title>Long sentences <span class="chip ml-1">{{ s.longSentences.length }}</span></template>
                <ul class="max-h-80 divide-y divide-line overflow-auto text-sm">
                    <li v-for="(x, i) in s.longSentences" :key="i" class="px-4 py-2">
                        <span class="chip mr-1.5 !text-warn">{{ x.words }} words</span>{{ x.text }}
                    </li>
                    <li v-if="!s.longSentences.length" class="px-4 py-6 text-center text-muted">No sentences over 25 words.</li>
                </ul>
            </Panel>
            <Panel title="Most used words" flush>
                <ul class="divide-y divide-line text-sm">
                    <li v-for="[w, n] in s.top" :key="w" class="flex items-center gap-3 px-4 py-1.5">
                        <span class="min-w-0 flex-1 truncate">{{ w }}</span>
                        <div class="h-1.5 w-24 overflow-hidden rounded-full bg-subtle"><div class="h-full rounded-full bg-accent" :style="{ width: `${(n / s.top[0][1]) * 100}%` }" /></div>
                        <span class="w-8 text-right tabular-nums text-muted">{{ n }}</span>
                    </li>
                    <li v-if="!s.top.length" class="px-4 py-6 text-center text-muted">No words yet.</li>
                </ul>
            </Panel>
        </div>
    </ToolPage>
</template>
