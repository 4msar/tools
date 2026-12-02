<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useDebounceFn, useStorage } from "@vueuse/core";
import { ArrowLeftRight, ClipboardPaste, Languages, Square, Trash2 } from "lucide-vue-next";
import { Btn, CodeArea, CopyButton, Notice, Panel, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import { useHandoff } from "@/composables/handoff";
import { ask, engineProgress, engineStatus, isCached, stop, supportsWebGPU } from "@/chat/engine";
import { gcEnsureModel, gcSettings } from "@/chat/general";
import { createTranslator, hasTranslator, translatorAvailability, type Availability, type BuiltinTranslator } from "./builtinAi";
import { detectOffline } from "./detect";
import { LANGUAGE_OPTIONS, displayName } from "./locales";

type Engine = "auto" | "browser" | "llm";
const prefs = useStorage("devtools:translator", { source: "auto", target: "en", engine: "auto" as Engine });
const input = ref("");
const output = ref("");
const busy = ref(false);
const error = ref("");
const progress = ref<number | null>(null);
const usedEngine = ref<"browser" | "llm" | "">("");
const needsConsent = ref(false);

const detected = computed(() => (prefs.value.source === "auto" && input.value.trim().length >= 3 ? detectOffline(input.value, 1)[0] : undefined));
const sourceLang = computed(() => (prefs.value.source === "auto" ? detected.value?.code ?? "" : prefs.value.source));
const baseLang = (c: string) => c.split("-")[0];

const browserOk = hasTranslator();
const gpuOk = ref(true);
const pairAvail = ref<Availability>("unavailable");
onMounted(async () => (gpuOk.value = await supportsWebGPU()));

watch(
    [sourceLang, () => prefs.value.target],
    async ([s, t]) => {
        pairAvail.value = s && t && browserOk ? await translatorAvailability(baseLang(s), t) : "unavailable";
    },
    { immediate: true },
);

const engine = computed<"browser" | "llm" | null>(() => {
    const e = prefs.value.engine;
    if (e === "browser") return browserOk ? "browser" : null;
    if (e === "llm") return gpuOk.value ? "llm" : null;
    if (browserOk && (pairAvail.value !== "unavailable" || !sourceLang.value)) return "browser";
    return gpuOk.value ? "llm" : null;
});

const cache = new Map<string, BuiltinTranslator>();
async function viaBrowser(s: string, t: string) {
    const key = `${s}>${t}`;
    let tr = cache.get(key);
    if (!tr) {
        if (pairAvail.value !== "available") progress.value = 0;
        tr = await createTranslator(s, t, (p) => (progress.value = p));
        cache.set(key, tr);
        pairAvail.value = "available";
        progress.value = null;
    }
    const parts = input.value.split(/(\n+)/);
    output.value = "";
    for (const part of parts) {
        output.value += /^\n+$/.test(part) || !part.trim() ? part : await tr.translate(part);
    }
}

async function viaLlm(s: string, t: string) {
    await gcEnsureModel();
    output.value = "";
    const from = s ? displayName(s) : "the source language";
    await ask(
        [
            { role: "system", content: `You are a professional translator. Translate the user's text from ${from} to ${displayName(t)}. Keep the meaning, tone, formatting, line breaks, placeholders and code unchanged. Reply with the translation only, no notes or quotes.` },
            { role: "user", content: input.value },
        ],
        (tok) => (output.value += tok),
        { temperature: 0.1, max_tokens: Math.min(4096, Math.max(256, input.value.length * 2)) },
    );
}

async function translate(confirmed = false) {
    if (!input.value.trim() || busy.value) return;
    needsConsent.value = false;
    const s = sourceLang.value, t = prefs.value.target;
    error.value = "";
    if (s && baseLang(s) === baseLang(t)) {
        output.value = input.value;
        return;
    }
    const e = engine.value;
    if (!e) {
        error.value = "No translation engine is available here. Use Chrome 138+ on desktop, or a browser with WebGPU for the local AI model.";
        return;
    }
    if (e === "browser" && !s) {
        error.value = "Couldn't detect the source language. Pick it from the list.";
        return;
    }
    if (e === "llm" && !confirmed && !(await isCached(gcSettings.value.modelId).catch(() => false))) {
        needsConsent.value = true;
        return;
    }
    busy.value = true;
    usedEngine.value = e;
    try {
        if (e === "browser") await viaBrowser(baseLang(s), t);
        else await viaLlm(s, t);
    } catch (err) {
        progress.value = null;
        error.value = err instanceof Error ? err.message : String(err);
    } finally {
        busy.value = false;
    }
}

const autoTranslate = useDebounceFn(() => engine.value === "browser" && pairAvail.value === "available" && translate(), 500);
watch([input, () => prefs.value.target, () => prefs.value.source], autoTranslate);

function swap() {
    const s = sourceLang.value;
    if (!s) return;
    prefs.value.source = prefs.value.target;
    prefs.value.target = baseLang(s);
    if (output.value) [input.value, output.value] = [output.value, ""];
}
function cancel() {
    stop();
    busy.value = false;
}
async function paste() {
    input.value = await readClipboard();
}

const llmLoading = computed(() => usedEngine.value === "llm" && engineStatus.value === "downloading");

useHandoff<{ input?: string; source?: string; target?: string }>("translator", (p) => {
    if (p.source) prefs.value.source = p.source;
    if (p.target) prefs.value.target = p.target;
    if (p.input != null) {
        input.value = p.input;
        if (p.target) translate();
    }
});
</script>

<template>
    <ToolPage>
        <template #actions>
            <select v-model="prefs.engine" class="select !h-8 !w-auto !py-0 text-xs" title="Translation engine">
                <option value="auto">Engine: Auto</option>
                <option value="browser" :disabled="!browserOk">Browser translator{{ browserOk ? "" : " (not available)" }}</option>
                <option value="llm" :disabled="!gpuOk">Local AI model{{ gpuOk ? "" : " (needs WebGPU)" }}</option>
            </select>
        </template>

        <div class="flex flex-wrap items-center gap-2">
            <select v-model="prefs.source" class="select !w-auto min-w-44 flex-1 sm:flex-none">
                <option value="auto">Detect language{{ detected ? ` (${detected.name})` : "" }}</option>
                <option v-for="l in LANGUAGE_OPTIONS" :key="l.code" :value="l.code">{{ l.name }}</option>
            </select>
            <Btn variant="ghost" title="Swap languages" :disabled="!sourceLang" @click="swap"><ArrowLeftRight /></Btn>
            <select v-model="prefs.target" class="select !w-auto min-w-44 flex-1 sm:flex-none">
                <option v-for="l in LANGUAGE_OPTIONS" :key="l.code" :value="l.code">{{ l.name }}</option>
            </select>
            <Btn v-if="!busy" variant="primary" class="ml-auto" :disabled="!input.trim()" @click="translate()"><Languages /> Translate</Btn>
            <Btn v-else variant="secondary" class="ml-auto" @click="cancel"><Square /> Stop</Btn>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
            <Panel flush>
                <template #title>{{ sourceLang ? displayName(sourceLang) : "Source" }}</template>
                <template #actions>
                    <Btn size="sm" variant="ghost" @click="paste"><ClipboardPaste /> Paste</Btn>
                    <Btn size="sm" variant="ghost" :disabled="!input" @click="(input = ''), (output = '')"><Trash2 /> Clear</Btn>
                </template>
                <CodeArea v-model="input" height="18rem" placeholder="Type or paste text to translate…" />
                <div class="border-t border-line px-4 py-2 text-xs text-muted">{{ input.length.toLocaleString() }} characters</div>
            </Panel>
            <Panel flush>
                <template #title>{{ displayName(prefs.target) }}</template>
                <template #actions><CopyButton :text="output" /></template>
                <CodeArea :model-value="output" readonly height="18rem" :placeholder="busy ? 'Translating…' : 'Translation appears here'" />
                <div class="border-t border-line px-4 py-2 text-xs text-muted">
                    <template v-if="progress !== null">Downloading language pack… {{ Math.round(progress * 100) }}%</template>
                    <template v-else-if="llmLoading">Loading {{ gcSettings.modelId }}… {{ Math.round(engineProgress.progress * 100) }}%</template>
                    <template v-else-if="engine === 'browser'">Chrome's built-in translator, on your device{{ pairAvail === "downloadable" ? " · this language pair downloads on first use" : "" }}</template>
                    <template v-else-if="engine === 'llm'">Local AI model ({{ gcSettings.modelId }}) via WebGPU · change it in General Chat</template>
                    <template v-else>No engine available</template>
                </div>
            </Panel>
        </div>

        <Notice v-if="error" type="error">{{ error }}</Notice>
        <Notice v-if="needsConsent" type="warning">
            <div class="flex flex-wrap items-center gap-3">
                <span class="min-w-0 flex-1">
                    {{ browserOk ? "The browser has no translator for this language pair, so" : "This browser has no built-in translator, so" }} translation runs on the local AI model
                    <span class="code">{{ gcSettings.modelId }}</span>. It downloads once (hundreds of MB) and is cached for offline use. Small models can make mistakes; review important text.
                </span>
                <Btn size="sm" variant="primary" @click="translate(true)">Download and translate</Btn>
            </div>
        </Notice>
    </ToolPage>
</template>
