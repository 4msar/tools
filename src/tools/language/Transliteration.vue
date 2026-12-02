<script setup lang="ts">
import { computed, ref } from "vue";
import anyAscii from "any-ascii";
import { ClipboardPaste, Sparkles, Trash2 } from "lucide-vue-next";
import { Btn, CodeArea, CopyButton, Field, Panel, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import { useHandoff } from "@/composables/handoff";

const SAMPLE = `Привет, мир!
Καλημέρα κόσμε
আমার সোনার বাংলা
مرحبا بالعالم
東京で寿司を食べました
Crème brûlée à la française — Straße, Ærøskøbing, İstanbul`;

const input = ref(SAMPLE);
const sep = ref("-");
const lower = ref(true);
const maxLen = ref<number | "">("");
const dropWords = ref(false);
const STOP = new Set(["a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "at", "by", "with"]);

const latin = computed(() => anyAscii(input.value));
const stripped = computed(() => input.value.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC"));

function slugify(line: string) {
    let s = anyAscii(line).replace(/['’]/g, "");
    if (lower.value) s = s.toLowerCase();
    let words = s.split(/[^A-Za-z0-9]+/).filter(Boolean);
    if (dropWords.value) words = words.filter((w) => !STOP.has(w.toLowerCase()));
    let out = words.join(sep.value);
    const n = Number(maxLen.value);
    if (n > 0 && out.length > n) {
        out = out.slice(0, n);
        const cut = out.lastIndexOf(sep.value);
        if (sep.value && cut > n / 2) out = out.slice(0, cut);
    }
    return out;
}
const slugs = computed(() => input.value.split(/\r?\n/).map(slugify).join("\n"));

const nonAscii = computed(() => [...input.value].filter((c) => c.charCodeAt(0) > 127).length);

async function paste() {
    input.value = await readClipboard();
}

useHandoff<{ input?: string }>("transliteration", (p) => {
    if (p.input != null) input.value = p.input;
});
</script>

<template>
    <ToolPage>
        <Panel title="Input" flush>
            <template #actions>
                <Btn size="sm" variant="ghost" @click="input = SAMPLE"><Sparkles /> Sample</Btn>
                <Btn size="sm" variant="ghost" @click="paste"><ClipboardPaste /> Paste</Btn>
                <Btn size="sm" variant="ghost" :disabled="!input" @click="input = ''"><Trash2 /> Clear</Btn>
            </template>
            <CodeArea v-model="input" height="10rem" :wrap="false" placeholder="Text in any script…" />
            <div class="border-t border-line px-4 py-2 text-xs text-muted">{{ nonAscii }} non-ASCII characters</div>
        </Panel>

        <div class="grid gap-4 lg:grid-cols-2">
            <Panel title="Latin (ASCII)" flush>
                <template #actions><CopyButton :text="latin" /></template>
                <CodeArea :model-value="latin" readonly height="10rem" :wrap="false" />
                <div class="border-t border-line px-4 py-2 text-xs text-muted">Every script romanized to plain ASCII with any-ascii. CJK becomes pinyin or romaji without tones.</div>
            </Panel>
            <Panel title="Accents removed" flush>
                <template #actions><CopyButton :text="stripped" /></template>
                <CodeArea :model-value="stripped" readonly height="10rem" :wrap="false" />
                <div class="border-t border-line px-4 py-2 text-xs text-muted">Strips diacritics (é → e) and keeps the original script.</div>
            </Panel>
        </div>

        <Panel title="URL slugs" flush>
            <template #actions><CopyButton :text="slugs" /></template>
            <div class="flex flex-wrap items-end gap-4 border-b border-line p-4 text-sm">
                <Field label="Separator"><input v-model="sep" class="input !w-20 font-mono" maxlength="3" /></Field>
                <Field label="Max length"><input v-model.number="maxLen" type="number" min="0" class="input !w-28" placeholder="none" /></Field>
                <label class="flex h-10 items-center gap-2"><input v-model="lower" type="checkbox" class="checkbox" /> Lowercase</label>
                <label class="flex h-10 items-center gap-2"><input v-model="dropWords" type="checkbox" class="checkbox" /> Drop stop words (a, the, of…)</label>
            </div>
            <CodeArea :model-value="slugs" readonly height="10rem" :wrap="false" />
            <div class="border-t border-line px-4 py-2 text-xs text-muted">One slug per input line.</div>
        </Panel>
    </ToolPage>
</template>
