<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useDebounceFn } from "@vueuse/core";
import { ClipboardPaste, Languages, Sparkles, Trash2 } from "lucide-vue-next";
import { Btn, CodeArea, Notice, Panel, ToolPage } from "@/components/ui";
import { readClipboard } from "@/composables/useClipboard";
import { sendToTool, useHandoff } from "@/composables/handoff";
import { useRouter } from "vue-router";
import { detectOffline, scriptMix, type Guess } from "./detect";
import { detectorAvailability, getDetector, type Availability } from "./builtinAi";
import { displayName } from "./locales";

const SAMPLES = [
    "La vie est belle quand on prend le temps de regarder autour de soi.",
    "Die Grenzen meiner Sprache bedeuten die Grenzen meiner Welt.",
    "আমার সোনার বাংলা, আমি তোমায় ভালোবাসি।",
    "Мы все учились понемногу, чему-нибудь и как-нибудь.",
    "知らぬが仏ということわざがあります。",
    "El que lee mucho y anda mucho, ve mucho y sabe mucho.",
];
const text = ref(SAMPLES[0]);
const offline = computed<Guess[]>(() => (text.value.trim() ? detectOffline(text.value) : []));
const scripts = computed(() => scriptMix(text.value));

const avail = ref<Availability>("unavailable");
const browser = ref<Guess[]>([]);
const progress = ref<number | null>(null);
const browserError = ref("");

onMounted(async () => {
    avail.value = await detectorAvailability();
    if (avail.value === "available") runBrowser();
});

async function runBrowser() {
    browserError.value = "";
    if (!text.value.trim()) {
        browser.value = [];
        return;
    }
    try {
        if (avail.value !== "available") progress.value = 0;
        const d = await getDetector((p) => (progress.value = p));
        avail.value = "available";
        progress.value = null;
        const res = await d.detect(text.value);
        browser.value = res
            .filter((r) => r.detectedLanguage !== "und")
            .slice(0, 5)
            .map((r) => ({ code: r.detectedLanguage, name: displayName(r.detectedLanguage) || r.detectedLanguage, score: r.confidence }));
    } catch (e) {
        progress.value = null;
        browserError.value = e instanceof Error ? e.message : String(e);
    }
}
const debounced = useDebounceFn(runBrowser, 300);
watch(text, () => avail.value === "available" && debounced());

const top = computed(() => browser.value[0] ?? offline.value[0]);
const short = computed(() => text.value.trim().length > 0 && text.value.trim().length < 20);

const router = useRouter();
function translate() {
    sendToTool("translator", { input: text.value, source: top.value?.code });
    router.push("/translator");
}
async function paste() {
    text.value = await readClipboard();
}

useHandoff<{ input?: string }>("language-detector", (p) => {
    if (p.input != null) text.value = p.input;
});
</script>

<template>
    <ToolPage>
        <Panel title="Text" flush>
            <template #actions>
                <Btn size="sm" variant="ghost" @click="text = SAMPLES[(SAMPLES.indexOf(text) + 1) % SAMPLES.length]"><Sparkles /> Sample</Btn>
                <Btn size="sm" variant="ghost" @click="paste"><ClipboardPaste /> Paste</Btn>
                <Btn size="sm" variant="ghost" :disabled="!text" @click="text = ''"><Trash2 /> Clear</Btn>
            </template>
            <CodeArea v-model="text" height="10rem" placeholder="Paste text in any language…" />
        </Panel>

        <div v-if="top" class="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4">
            <div class="min-w-0 flex-1">
                <div class="text-xs text-muted">Most likely</div>
                <div class="font-display text-2xl font-semibold">{{ top.name }} <span class="code align-middle text-sm">{{ top.code }}</span></div>
                <div v-if="displayName(top.code, 'language', top.code) !== top.name" class="text-sm text-muted" dir="auto">{{ displayName(top.code, "language", top.code) }}</div>
            </div>
            <Btn variant="primary" @click="translate"><Languages /> Translate</Btn>
        </div>
        <Notice v-if="short" type="warning">Short texts are hard to classify. Add a sentence or two for a reliable result.</Notice>

        <div class="grid gap-4 lg:grid-cols-3">
            <Panel title="Statistical model (offline)">
                <p class="mb-3 text-xs text-muted">Trigram matching across 82 languages with franc. Scores are relative: 1 is the best match.</p>
                <ul class="space-y-2.5">
                    <li v-for="g in offline" :key="g.code">
                        <div class="flex justify-between text-sm"><span>{{ g.name }} <span class="text-xs text-muted">{{ g.code }}</span></span><span class="tabular-nums text-muted">{{ g.score.toFixed(2) }}</span></div>
                        <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle"><div class="h-full rounded-full bg-accent" :style="{ width: `${g.score * 100}%` }" /></div>
                    </li>
                    <li v-if="!offline.length" class="text-sm text-muted">No result yet.</li>
                </ul>
            </Panel>

            <Panel title="Browser model">
                <p class="mb-3 text-xs text-muted">Chrome's built-in on-device language detector. Confidence is a probability.</p>
                <template v-if="avail === 'unavailable'">
                    <p class="text-sm text-muted">This browser has no built-in language detector. It ships in Chrome 138 and later on desktop.</p>
                </template>
                <template v-else-if="avail !== 'available'">
                    <Btn :disabled="progress !== null" @click="runBrowser">{{ progress !== null ? `Downloading… ${Math.round(progress * 100)}%` : "Download detector model" }}</Btn>
                    <p class="mt-2 text-xs text-muted">A small model is downloaded once by Chrome and runs on your device.</p>
                </template>
                <ul v-else class="space-y-2.5">
                    <li v-for="g in browser" :key="g.code">
                        <div class="flex justify-between text-sm"><span>{{ g.name }} <span class="text-xs text-muted">{{ g.code }}</span></span><span class="tabular-nums text-muted">{{ (g.score * 100).toFixed(1) }}%</span></div>
                        <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle"><div class="h-full rounded-full bg-accent" :style="{ width: `${g.score * 100}%` }" /></div>
                    </li>
                    <li v-if="!browser.length" class="text-sm text-muted">No result yet.</li>
                </ul>
                <p v-if="browserError" class="mt-2 text-xs text-danger">{{ browserError }}</p>
            </Panel>

            <Panel title="Scripts">
                <p class="mb-3 text-xs text-muted">Share of letters in each Unicode script.</p>
                <ul class="space-y-2.5">
                    <li v-for="s in scripts" :key="s.name">
                        <div class="flex justify-between text-sm"><span>{{ s.name }}</span><span class="tabular-nums text-muted">{{ s.count }} · {{ Math.round(s.share * 100) }}%</span></div>
                        <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle"><div class="h-full rounded-full bg-info" :style="{ width: `${s.share * 100}%` }" /></div>
                    </li>
                    <li v-if="!scripts.length" class="text-sm text-muted">No letters found.</li>
                </ul>
            </Panel>
        </div>
    </ToolPage>
</template>
