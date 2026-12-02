<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { CopyButton, Field, Notice, Panel, Tabs, ToolPage } from "@/components/ui";
import { useHandoff } from "@/composables/handoff";
import { displayName } from "./locales";

const tag = ref("zh-Hant-TW-u-ca-roc-nu-hanidec");

type LocaleExtra = Intl.Locale & {
    getTextInfo?: () => { direction: string };
    textInfo?: { direction: string };
    getWeekInfo?: () => { firstDay: number; weekend: number[]; minimalDays: number };
    weekInfo?: { firstDay: number; weekend: number[]; minimalDays: number };
    getHourCycles?: () => string[];
    hourCycles?: string[];
    getTimeZones?: () => string[] | undefined;
    timeZones?: string[];
    getCalendars?: () => string[];
    calendars?: string[];
};

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const parsed = computed(() => {
    const t = tag.value.trim();
    if (!t) return null;
    try {
        const loc = new Intl.Locale(t) as LocaleExtra;
        const max = loc.maximize() as LocaleExtra;
        const text = max.getTextInfo?.() ?? max.textInfo;
        const week = (loc.region ? loc : max).getWeekInfo?.() ?? (loc.region ? loc : max).weekInfo;
        const hours = max.getHourCycles?.() ?? max.hourCycles;
        const tz = max.getTimeZones?.() ?? max.timeZones;
        const cals = max.getCalendars?.() ?? max.calendars;
        const own = displayName(loc.baseName, "language", loc.baseName);
        const supported = Intl.DateTimeFormat.supportedLocalesOf([loc.baseName]).length > 0;
        const parts: [string, string, string][] = [
            ["Language", loc.language, displayName(loc.language)],
            ["Script", loc.script ?? "", loc.script ? displayName(loc.script, "script") : ""],
            ["Region", loc.region ?? "", loc.region ? displayName(loc.region, "region") : ""],
            ["Calendar", loc.calendar ?? "", loc.calendar ? displayName(loc.calendar, "calendar") : ""],
            ["Numbering system", loc.numberingSystem ?? "", ""],
            ["Hour cycle", loc.hourCycle ?? "", ""],
            ["Collation", loc.collation ?? "", ""],
            ["Case first", loc.caseFirst ?? "", ""],
        ];
        const variants = t.split(/-u-|-x-|-t-/i)[0].split("-").filter((p) => /^(\d[\da-z]{3}|[\da-z]{5,8})$/i.test(p));
        if (variants.length) parts.push(["Variants", variants.join(", "), ""]);
        return {
            canonical: loc.toString(),
            base: loc.baseName,
            maximized: max.toString(),
            minimized: loc.minimize().toString(),
            english: displayName(loc.baseName),
            own,
            supported,
            parts: parts.filter((p) => p[1]),
            facts: [
                ["Text direction", text?.direction === "rtl" ? "Right to left" : text?.direction === "ltr" ? "Left to right" : ""],
                ["Week starts on", week ? DAYS[week.firstDay] : ""],
                ["Weekend", week ? week.weekend.map((d) => DAYS[d]).join(", ") : ""],
                ["Hour cycles", hours?.join(", ") ?? ""],
                ["Calendars", cals?.join(", ") ?? ""],
                ["Time zones", tz?.join(", ") ?? ""],
                ["Sample number", new Intl.NumberFormat(loc.toString()).format(1234567.89)],
                ["Sample date", new Intl.DateTimeFormat(loc.toString(), { dateStyle: "full" }).format(new Date())],
            ].filter((f) => f[1]) as [string, string][],
            error: "",
        };
    } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) } as const;
    }
});

// ----- reference -----
type RefKind = "language" | "region" | "script" | "currency";
const refKind = ref<RefKind>("language");
const q = ref("");
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SCRIPTS = [
    "Adlm", "Arab", "Armn", "Beng", "Bopo", "Brai", "Cher", "Cyrl", "Deva", "Ethi", "Geor", "Grek", "Gujr", "Guru", "Hang", "Hani", "Hans", "Hant", "Hebr",
    "Hira", "Jpan", "Kana", "Khmr", "Knda", "Kore", "Laoo", "Latn", "Mlym", "Mong", "Mtei", "Mymr", "Olck", "Orya", "Sinh", "Syrc", "Taml", "Telu",
    "Tfng", "Thaa", "Thai", "Tibt", "Vaii", "Yiii", "Zmth", "Zsye", "Zyyy",
];
const lists = shallowRef<Record<RefKind, { code: string; name: string; own?: string }[]> | null>(null);
function build() {
    const two = [...A].flatMap((a) => [...A].map((b) => a + b));
    const three = two.flatMap((ab) => [...A].map((c) => ab + c));
    const language = two
        .map((c) => c.toLowerCase())
        .map((code) => ({ code, name: displayName(code), own: displayName(code, "language", code) }))
        .filter((x) => x.name && x.name !== x.code);
    const region = two.map((code) => ({ code, name: displayName(code, "region") })).filter((x) => x.name && x.name !== x.code);
    const script = SCRIPTS.map((code) => ({ code, name: displayName(code, "script") }));
    const currency = three.map((code) => ({ code, name: displayName(code, "currency") })).filter((x) => x.name && x.name !== x.code);
    lists.value = { language, region, script, currency };
}
const filtered = computed(() => {
    if (!lists.value) build();
    const s = q.value.trim().toLowerCase();
    const all = lists.value![refKind.value];
    return s ? all.filter((x) => x.code.toLowerCase().includes(s) || x.name.toLowerCase().includes(s) || x.own?.toLowerCase().includes(s)) : all;
});

const EXAMPLES = ["en-US", "pt-BR", "sr-Latn-RS", "ar-EG-u-nu-arab", "de-DE-u-co-phonebk", "ja-JP-u-ca-japanese", "bn", "he"];

useHandoff<{ input?: string }>("locale-lookup", (p) => {
    if (p.input) tag.value = p.input;
});
</script>

<template>
    <ToolPage>
        <Panel title="Language tag">
            <Field hint="Any BCP 47 tag, including -u- extensions for calendar, numbering system, collation and hour cycle.">
                <input v-model="tag" class="input font-mono" spellcheck="false" placeholder="e.g. en-GB" />
            </Field>
            <div class="mt-3 flex flex-wrap gap-1.5">
                <button v-for="e in EXAMPLES" :key="e" type="button" class="chip font-mono hover:text-fg" @click="tag = e">{{ e }}</button>
            </div>
        </Panel>

        <Notice v-if="parsed?.error" type="error">{{ parsed.error }}</Notice>

        <div v-else-if="parsed" class="grid gap-4 lg:grid-cols-2">
            <Panel title="Parsed" flush>
                <dl class="divide-y divide-line text-sm">
                    <div class="flex items-center gap-3 px-4 py-2">
                        <dt class="w-36 shrink-0 text-muted">Name</dt>
                        <dd class="min-w-0">{{ parsed.english || "Unknown" }}<span v-if="parsed.own && parsed.own !== parsed.english" class="text-muted"> · {{ parsed.own }}</span></dd>
                    </div>
                    <div v-for="[k, v] in [['Canonical', parsed.canonical], ['Base name', parsed.base], ['Maximized', parsed.maximized], ['Minimized', parsed.minimized]]" :key="k" class="flex items-center gap-3 px-4 py-1.5">
                        <dt class="w-36 shrink-0 text-muted">{{ k }}</dt>
                        <dd class="min-w-0 flex-1 truncate font-mono">{{ v }}</dd>
                        <CopyButton :text="v!" icon-only />
                    </div>
                    <div v-for="[k, code, name] in parsed.parts" :key="k" class="flex items-center gap-3 px-4 py-2">
                        <dt class="w-36 shrink-0 text-muted">{{ k }}</dt>
                        <dd class="min-w-0"><span class="code">{{ code }}</span> <span v-if="name">{{ name }}</span></dd>
                    </div>
                    <div class="flex items-center gap-3 px-4 py-2">
                        <dt class="w-36 shrink-0 text-muted">This browser</dt>
                        <dd>{{ parsed.supported ? "Has locale data for this tag" : "Falls back to another locale" }}</dd>
                    </div>
                </dl>
            </Panel>
            <Panel title="Locale data" flush>
                <dl class="divide-y divide-line text-sm">
                    <div v-for="[k, v] in parsed.facts" :key="k" class="flex gap-3 px-4 py-2">
                        <dt class="w-36 shrink-0 text-muted">{{ k }}</dt>
                        <dd class="min-w-0 break-words" dir="auto">{{ v }}</dd>
                    </div>
                </dl>
            </Panel>
        </div>

        <Panel flush>
            <template #title>Code reference <span class="chip ml-1">{{ filtered.length }}</span></template>
            <template #actions>
                <Tabs
                    v-model="refKind"
                    size="sm"
                    :options="[
                        { value: 'language', label: 'Languages (ISO 639-1)' },
                        { value: 'region', label: 'Regions (ISO 3166)' },
                        { value: 'script', label: 'Scripts (ISO 15924)' },
                        { value: 'currency', label: 'Currencies (ISO 4217)' },
                    ]"
                />
            </template>
            <div class="border-b border-line p-3"><input v-model="q" class="input" placeholder="Search by code or name…" /></div>
            <div class="max-h-96 overflow-auto">
                <table class="w-full text-left text-sm">
                    <tbody>
                        <tr v-for="x in filtered" :key="x.code" class="cursor-pointer border-b border-line last:border-0 hover:bg-subtle" @click="refKind === 'language' || refKind === 'region' ? (tag = refKind === 'language' ? x.code : `und-${x.code}`) : undefined">
                            <td class="w-24 px-4 py-1.5 font-mono">{{ x.code }}</td>
                            <td class="px-4 py-1.5">{{ x.name }}</td>
                            <td v-if="refKind === 'language'" class="px-4 py-1.5 text-muted" dir="auto">{{ x.own !== x.name ? x.own : "" }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </Panel>
    </ToolPage>
</template>
