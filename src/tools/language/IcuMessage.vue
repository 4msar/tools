<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { IntlMessageFormat } from "intl-messageformat";
import { Sparkles } from "lucide-vue-next";
import { Btn, CodeArea, CodeBlock, CopyButton, Field, Notice, Panel, ToolPage } from "@/components/ui";
import { useHandoff } from "@/composables/handoff";
import { COMMON_LOCALES, displayName, parseLocaleList } from "./locales";

const EXAMPLES: Record<string, string> = {
    Plural: "{count, plural, =0 {No new messages} one {# new message} other {# new messages}}",
    "Select + plural": "{gender, select, female {She} male {He} other {They}} invited {guests, plural, one {one guest} other {# guests}} to {party}.",
    Ordinal: "You finished {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}!",
    "Number & date": "Your order of {total, number, ::currency/EUR} ships on {date, date, long} at {date, time, short}.",
    "Rich text": "Read the <link>terms</link> before {deadline, date, medium}.",
    "Russian plural": "{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}",
};

const message = ref(EXAMPLES["Select + plural"]);
const localeInput = ref("en, de, ru, ar, ja");
const locales = computed(() => parseLocaleList(localeInput.value));

type VarKind = "string" | "number" | "date" | "select" | "tag";
interface VarInfo { kind: VarKind; options?: string[]; plural?: "cardinal" | "ordinal"; pluralKeys?: string[] }

interface El { type: number; value?: string; options?: Record<string, { value: El[] }>; pluralType?: "cardinal" | "ordinal"; children?: El[] }

const ast = computed(() => {
    try {
        return { els: new IntlMessageFormat(message.value, "en").getAst() as unknown as El[], error: "" };
    } catch (e) {
        return { els: [] as El[], error: e instanceof Error ? e.message : String(e) };
    }
});

const vars = computed(() => {
    const out = new Map<string, VarInfo>();
    const walk = (els: El[]) => {
        for (const el of els) {
            const name = el.value ?? "";
            if (el.type === 1 && !out.has(name)) out.set(name, { kind: "string" });
            else if (el.type === 2) out.set(name, { kind: "number" });
            else if (el.type === 3 || el.type === 4) out.set(name, { kind: "date" });
            else if (el.type === 5) out.set(name, { kind: "select", options: Object.keys(el.options ?? {}) });
            else if (el.type === 6) out.set(name, { kind: "number", plural: el.pluralType, pluralKeys: Object.keys(el.options ?? {}) });
            else if (el.type === 8) out.set(name, { kind: "tag" });
            if (el.options) for (const o of Object.values(el.options)) walk(o.value);
            if (el.children) walk(el.children);
        }
    };
    walk(ast.value.els);
    return [...out.entries()];
});

const values = reactive<Record<string, string>>({});
const DEFAULTS: Record<VarKind, string> = { string: "", number: "3", date: new Date().toISOString().slice(0, 16), select: "", tag: "" };
const NAMED: Record<string, string> = { party: "the launch", name: "Sam", user: "Sam", total: "129.5" };
watch(
    vars,
    (vs) => {
        for (const [name, info] of vs) {
            if (values[name] != null) continue;
            values[name] = info.kind === "select" ? (info.options?.find((o) => o !== "other") ?? "other") : NAMED[name] ?? (info.kind === "string" ? name : DEFAULTS[info.kind]);
        }
    },
    { immediate: true },
);

function argValues() {
    const out: Record<string, unknown> = {};
    for (const [name, info] of vars.value) {
        const v = values[name] ?? "";
        if (info.kind === "number") out[name] = Number(v);
        else if (info.kind === "date") out[name] = new Date(v);
        else if (info.kind === "tag") out[name] = (chunks: unknown[]) => `[${chunks.join("")}]`;
        else out[name] = v;
    }
    return out;
}

const results = computed(() =>
    locales.value.valid.map((locale) => {
        const missing: string[] = [];
        for (const [name, info] of vars.value) {
            if (!info.pluralKeys) continue;
            const cats = new Intl.PluralRules(locale, { type: info.plural }).resolvedOptions().pluralCategories;
            const lacking = cats.filter((c) => c !== "other" && !info.pluralKeys!.includes(c));
            if (lacking.length) missing.push(`${name}: ${lacking.join(", ")}`);
        }
        try {
            const out = new IntlMessageFormat(message.value, locale).format(argValues());
            return { locale, out: Array.isArray(out) ? out.join("") : String(out), error: "", missing };
        } catch (e) {
            return { locale, out: "", error: e instanceof Error ? e.message : String(e), missing };
        }
    }),
);

const code = computed(() => {
    const args = vars.value
        .filter(([, i]) => i.kind !== "tag")
        .map(([n, i]) => `  ${n}: ${i.kind === "number" ? Number(values[n]) : i.kind === "date" ? `new Date("${values[n]}")` : JSON.stringify(values[n])},`)
        .join("\n");
    return `import { IntlMessageFormat } from "intl-messageformat";\n\nconst msg = new IntlMessageFormat(${JSON.stringify(message.value)}, "${locales.value.valid[0] ?? "en"}");\nmsg.format({\n${args}\n});`;
});

useHandoff<{ input?: string; locales?: string }>("icu-message", (p) => {
    if (p.input) message.value = p.input;
    if (p.locales) localeInput.value = p.locales;
});
</script>

<template>
    <ToolPage>
        <Panel title="Message" flush>
            <template #actions>
                <Btn v-for="(m, k) in EXAMPLES" :key="k" size="sm" variant="ghost" @click="message = m"><Sparkles v-if="k === 'Plural'" />{{ k }}</Btn>
            </template>
            <CodeArea v-model="message" height="7rem" :invalid="!!ast.error" placeholder="{count, plural, one {# item} other {# items}}" />
        </Panel>
        <Notice v-if="ast.error" type="error">{{ ast.error }}</Notice>

        <div class="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <Panel title="Values">
                <div class="space-y-3">
                    <Field label="Locales" hint="Comma separated">
                        <input v-model="localeInput" class="input font-mono" list="icu-locales" spellcheck="false" />
                        <datalist id="icu-locales"><option v-for="l in COMMON_LOCALES" :key="l" :value="l" /></datalist>
                    </Field>
                    <template v-for="[name, info] in vars" :key="name">
                        <Field v-if="info.kind !== 'tag'" :hint="info.plural ? `${info.plural} plural` : info.kind">
                            <template #default>
                                <span class="label font-mono">{{ name }}</span>
                                <select v-if="info.kind === 'select'" v-model="values[name]" class="select">
                                    <option v-for="o in info.options" :key="o">{{ o }}</option>
                                </select>
                                <input v-else-if="info.kind === 'date'" v-model="values[name]" type="datetime-local" class="input" />
                                <input v-else-if="info.kind === 'number'" v-model="values[name]" type="number" step="any" class="input" />
                                <input v-else v-model="values[name]" class="input" />
                            </template>
                        </Field>
                    </template>
                    <p v-if="vars.some(([, i]) => i.kind === 'tag')" class="text-xs text-muted">Tags like &lt;link&gt; render as [text] in the preview.</p>
                    <p v-if="!vars.length && !ast.error" class="text-sm text-muted">This message has no variables.</p>
                </div>
            </Panel>

            <Panel title="Output" flush>
                <ul class="divide-y divide-line">
                    <li v-for="r in results" :key="r.locale" class="flex items-start gap-3 px-4 py-2.5">
                        <div class="w-28 shrink-0">
                            <div class="font-mono text-sm">{{ r.locale }}</div>
                            <div class="text-xs text-muted">{{ displayName(r.locale) }}</div>
                        </div>
                        <div class="min-w-0 flex-1 text-sm">
                            <div v-if="r.error" class="text-danger">{{ r.error }}</div>
                            <div v-else dir="auto">{{ r.out }}</div>
                            <div v-if="r.missing.length" class="mt-1 text-xs text-warn">Missing plural categories for this locale: {{ r.missing.join("; ") }}</div>
                        </div>
                        <CopyButton v-if="!r.error" :text="r.out" icon-only />
                    </li>
                    <li v-if="!results.length" class="px-4 py-6 text-center text-sm text-muted">Add at least one locale.</li>
                </ul>
            </Panel>
        </div>

        <Panel title="Code" flush>
            <template #actions><CopyButton :text="code" /></template>
            <CodeBlock :code="code" language="javascript" />
        </Panel>
    </ToolPage>
</template>
