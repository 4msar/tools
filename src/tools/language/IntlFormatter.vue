<script setup lang="ts">
import { computed, ref } from "vue";
import { CodeBlock, CopyButton, Field, Notice, Panel, Tabs, ToolPage } from "@/components/ui";
import { useHandoff } from "@/composables/handoff";
import { COMMON_LOCALES, displayName, parseLocaleList } from "./locales";

type Kind = "number" | "date" | "relative" | "plural" | "list" | "sort" | "names";
const kind = ref<Kind>("number");
const localeInput = ref("en-US, de-DE, fr-FR, ja-JP, ar-EG, hi-IN");
const locales = computed(() => parseLocaleList(localeInput.value));

// number
const num = ref("1234567.891");
const numStyle = ref<"decimal" | "percent" | "currency" | "unit">("currency");
const currency = ref("EUR");
const currencyDisplay = ref<"symbol" | "narrowSymbol" | "code" | "name">("symbol");
const unit = ref("kilometer-per-hour");
const unitDisplay = ref<"short" | "long" | "narrow">("short");
const notation = ref<"standard" | "scientific" | "engineering" | "compact">("standard");
const compactDisplay = ref<"short" | "long">("short");
const minFrac = ref<number | "">("");
const maxFrac = ref<number | "">("");
const signDisplay = ref<"auto" | "always" | "exceptZero" | "never">("auto");

// date
const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const dateValue = ref(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`);
const dateStyle = ref<"" | "full" | "long" | "medium" | "short">("full");
const timeStyle = ref<"" | "full" | "long" | "medium" | "short">("short");
const timeZone = ref("");
const calendar = ref("");
const hourCycle = ref<"" | "h12" | "h23">("");
const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
const calendars = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("calendar") ?? ["gregory"];

// relative
const relValue = ref(-3);
const relUnit = ref<Intl.RelativeTimeFormatUnit>("day");
const relNumeric = ref<"always" | "auto">("auto");
const relStyle = ref<"long" | "short" | "narrow">("long");

// plural
const pluralNum = ref("1, 2, 5, 21, 0.5");
const pluralType = ref<"cardinal" | "ordinal">("cardinal");

// list
const listItems = ref("apples, bananas, cherries");
const listType = ref<"conjunction" | "disjunction" | "unit">("conjunction");
const listStyle = ref<"long" | "short" | "narrow">("long");

// sort
const sortItems = ref("Äpfel\nzebra\nÖl\napple\nitem10\nitem2\nÉcole\nchâteau\nZoo");
const sortNumeric = ref(true);
const sortSensitivity = ref<"base" | "accent" | "case" | "variant">("variant");
const sortCaseFirst = ref<"false" | "upper" | "lower">("false");

// names
const namesCodes = ref("en, de, ja, zh-Hant, pt-BR, sr-Latn");
const namesType = ref<Intl.DisplayNamesType>("language");

const split = (s: string, re = /\s*,\s*/) => s.split(re).map((x) => x.trim()).filter(Boolean);
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v !== undefined)) as Partial<T>;

const spec = computed(() => {
    switch (kind.value) {
        case "number": {
            const o = clean({
                style: numStyle.value,
                currency: numStyle.value === "currency" ? currency.value.toUpperCase() : undefined,
                currencyDisplay: numStyle.value === "currency" ? currencyDisplay.value : undefined,
                unit: numStyle.value === "unit" ? unit.value : undefined,
                unitDisplay: numStyle.value === "unit" ? unitDisplay.value : undefined,
                notation: notation.value === "standard" ? undefined : notation.value,
                compactDisplay: notation.value === "compact" ? compactDisplay.value : undefined,
                minimumFractionDigits: minFrac.value,
                maximumFractionDigits: maxFrac.value,
                signDisplay: signDisplay.value === "auto" ? undefined : signDisplay.value,
            });
            return {
                ctor: "NumberFormat", opts: o, call: `format(${Number(num.value)})`,
                run: (l: string) => new Intl.NumberFormat(l, o as Intl.NumberFormatOptions).format(Number(num.value)),
            };
        }
        case "date": {
            const o = clean({ dateStyle: dateStyle.value, timeStyle: timeStyle.value, timeZone: timeZone.value, calendar: calendar.value, hourCycle: hourCycle.value });
            const d = new Date(dateValue.value);
            return {
                ctor: "DateTimeFormat", opts: o, call: `format(new Date("${d.toISOString()}"))`,
                run: (l: string) => new Intl.DateTimeFormat(l, o as Intl.DateTimeFormatOptions).format(d),
            };
        }
        case "relative": {
            const o = { numeric: relNumeric.value, style: relStyle.value };
            return {
                ctor: "RelativeTimeFormat", opts: o, call: `format(${relValue.value}, "${relUnit.value}")`,
                run: (l: string) => new Intl.RelativeTimeFormat(l, o).format(relValue.value, relUnit.value),
            };
        }
        case "plural": {
            const o = { type: pluralType.value };
            const ns = split(pluralNum.value).map(Number).filter((n) => !Number.isNaN(n));
            return {
                ctor: "PluralRules", opts: o, call: `select(${ns[0] ?? 1})`,
                run: (l: string) => {
                    const pr = new Intl.PluralRules(l, o);
                    return ns.map((n) => `${n} → ${pr.select(n)}`).join("  ·  ") + `\n(categories: ${pr.resolvedOptions().pluralCategories.join(", ")})`;
                },
            };
        }
        case "list": {
            const o = { type: listType.value, style: listStyle.value };
            const items = split(listItems.value);
            return {
                ctor: "ListFormat", opts: o, call: `format(${JSON.stringify(items)})`,
                run: (l: string) => new Intl.ListFormat(l, o).format(items),
            };
        }
        case "sort": {
            const o = clean({ numeric: sortNumeric.value || undefined, sensitivity: sortSensitivity.value, caseFirst: sortCaseFirst.value === "false" ? undefined : sortCaseFirst.value });
            const items = split(sortItems.value, /\r?\n/);
            return {
                ctor: "Collator", opts: o, call: `compare  // items.sort(collator.compare)`,
                run: (l: string) => [...items].sort(new Intl.Collator(l, o as Intl.CollatorOptions).compare).join(", "),
            };
        }
        case "names": {
            const o = { type: namesType.value };
            const codes = split(namesCodes.value);
            return {
                ctor: "DisplayNames", opts: o, call: `of("${codes[0] ?? ""}")`,
                run: (l: string) => codes.map((c) => `${c}: ${new Intl.DisplayNames(l, o).of(c) ?? "?"}`).join("  ·  "),
            };
        }
    }
});

const rows = computed(() =>
    locales.value.valid.map((l) => {
        try {
            return { locale: l, name: displayName(l), out: spec.value.run(l), error: false };
        } catch (e) {
            return { locale: l, name: displayName(l), out: e instanceof Error ? e.message : String(e), error: true };
        }
    }),
);

const code = computed(() => {
    const l = locales.value.valid[0] ?? "en-US";
    const opts = Object.keys(spec.value.opts).length ? `, ${JSON.stringify(spec.value.opts, null, 2).replace(/"(\w+)":/g, "$1:")}` : "";
    const v = kind.value === "sort" ? "collator" : "fmt";
    return `const ${v} = new Intl.${spec.value.ctor}("${l}"${opts});\n${v}.${spec.value.call};`;
});

const allText = computed(() => rows.value.map((r) => `${r.locale}\t${r.out}`).join("\n"));

useHandoff<{ kind?: Kind; locales?: string; value?: string; currency?: string }>("intl-formatter", (p) => {
    if (p.kind) kind.value = p.kind;
    if (p.locales) localeInput.value = p.locales;
    if (p.value != null) num.value = p.value;
    if (p.currency) {
        numStyle.value = "currency";
        currency.value = p.currency;
    }
});
</script>

<template>
    <ToolPage>
        <template #actions>
            <Tabs
                v-model="kind"
                size="sm"
                :options="[
                    { value: 'number', label: 'Number' },
                    { value: 'date', label: 'Date' },
                    { value: 'relative', label: 'Relative' },
                    { value: 'plural', label: 'Plural' },
                    { value: 'list', label: 'List' },
                    { value: 'sort', label: 'Sort' },
                    { value: 'names', label: 'Names' },
                ]"
            />
        </template>

        <Panel title="Locales">
            <Field hint="Separate with commas. Each locale gets a row in the results.">
                <input v-model="localeInput" class="input font-mono" list="intl-locales" spellcheck="false" />
            </Field>
            <datalist id="intl-locales"><option v-for="l in COMMON_LOCALES" :key="l" :value="l" /></datalist>
            <Notice v-if="locales.invalid.length" type="warning" class="mt-3">Not valid BCP 47 tags: {{ locales.invalid.join(", ") }}</Notice>
        </Panel>

        <Panel title="Options">
            <div v-if="kind === 'number'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Value"><input v-model="num" class="input font-mono" inputmode="decimal" /></Field>
                <Field label="Style">
                    <select v-model="numStyle" class="select"><option>decimal</option><option>percent</option><option>currency</option><option>unit</option></select>
                </Field>
                <template v-if="numStyle === 'currency'">
                    <Field label="Currency (ISO 4217)"><input v-model="currency" class="input font-mono uppercase" maxlength="3" /></Field>
                    <Field label="Currency display">
                        <select v-model="currencyDisplay" class="select"><option>symbol</option><option>narrowSymbol</option><option>code</option><option>name</option></select>
                    </Field>
                </template>
                <template v-if="numStyle === 'unit'">
                    <Field label="Unit" hint="e.g. kilogram, liter, megabyte, celsius"><input v-model="unit" class="input font-mono" /></Field>
                    <Field label="Unit display"><select v-model="unitDisplay" class="select"><option>short</option><option>long</option><option>narrow</option></select></Field>
                </template>
                <Field label="Notation">
                    <select v-model="notation" class="select"><option>standard</option><option>compact</option><option>scientific</option><option>engineering</option></select>
                </Field>
                <Field v-if="notation === 'compact'" label="Compact display"><select v-model="compactDisplay" class="select"><option>short</option><option>long</option></select></Field>
                <Field label="Min fraction digits"><input v-model.number="minFrac" type="number" min="0" max="20" class="input" placeholder="auto" /></Field>
                <Field label="Max fraction digits"><input v-model.number="maxFrac" type="number" min="0" max="20" class="input" placeholder="auto" /></Field>
                <Field label="Sign"><select v-model="signDisplay" class="select"><option>auto</option><option>always</option><option>exceptZero</option><option>never</option></select></Field>
            </div>

            <div v-else-if="kind === 'date'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Date and time"><input v-model="dateValue" type="datetime-local" class="input" /></Field>
                <Field label="Date style"><select v-model="dateStyle" class="select"><option value="">none</option><option>full</option><option>long</option><option>medium</option><option>short</option></select></Field>
                <Field label="Time style"><select v-model="timeStyle" class="select"><option value="">none</option><option>full</option><option>long</option><option>medium</option><option>short</option></select></Field>
                <Field label="Time zone">
                    <select v-model="timeZone" class="select"><option value="">Local</option><option v-for="z in zones" :key="z" :value="z">{{ z }}</option></select>
                </Field>
                <Field label="Calendar">
                    <select v-model="calendar" class="select"><option value="">Locale default</option><option v-for="c in calendars" :key="c" :value="c">{{ c }}</option></select>
                </Field>
                <Field label="Hour cycle"><select v-model="hourCycle" class="select"><option value="">Locale default</option><option>h12</option><option>h23</option></select></Field>
            </div>

            <div v-else-if="kind === 'relative'" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Value" hint="Negative is the past"><input v-model.number="relValue" type="number" class="input" /></Field>
                <Field label="Unit">
                    <select v-model="relUnit" class="select"><option v-for="u in ['second', 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year']" :key="u">{{ u }}</option></select>
                </Field>
                <Field label="Numeric" hint="auto gives &quot;yesterday&quot;"><select v-model="relNumeric" class="select"><option>auto</option><option>always</option></select></Field>
                <Field label="Style"><select v-model="relStyle" class="select"><option>long</option><option>short</option><option>narrow</option></select></Field>
            </div>

            <div v-else-if="kind === 'plural'" class="grid gap-3 sm:grid-cols-2">
                <Field label="Numbers" hint="Comma separated"><input v-model="pluralNum" class="input font-mono" /></Field>
                <Field label="Type" hint="ordinal gives 1st, 2nd, 3rd categories"><select v-model="pluralType" class="select"><option>cardinal</option><option>ordinal</option></select></Field>
            </div>

            <div v-else-if="kind === 'list'" class="grid gap-3 sm:grid-cols-3">
                <Field label="Items" hint="Comma separated"><input v-model="listItems" class="input" /></Field>
                <Field label="Type"><select v-model="listType" class="select"><option>conjunction</option><option>disjunction</option><option>unit</option></select></Field>
                <Field label="Style"><select v-model="listStyle" class="select"><option>long</option><option>short</option><option>narrow</option></select></Field>
            </div>

            <div v-else-if="kind === 'sort'" class="grid gap-3 lg:grid-cols-[2fr_1fr]">
                <Field label="Items" hint="One per line"><textarea v-model="sortItems" rows="6" class="input font-mono" spellcheck="false" /></Field>
                <div class="space-y-3">
                    <label class="flex items-center gap-2 text-sm"><input v-model="sortNumeric" type="checkbox" class="checkbox" /> Numeric (item2 before item10)</label>
                    <Field label="Sensitivity"><select v-model="sortSensitivity" class="select"><option>base</option><option>accent</option><option>case</option><option>variant</option></select></Field>
                    <Field label="Case first"><select v-model="sortCaseFirst" class="select"><option value="false">Locale default</option><option>upper</option><option>lower</option></select></Field>
                </div>
            </div>

            <div v-else class="grid gap-3 sm:grid-cols-2">
                <Field label="Codes" hint="Comma separated"><input v-model="namesCodes" class="input font-mono" /></Field>
                <Field label="Type">
                    <select v-model="namesType" class="select"><option>language</option><option>region</option><option>script</option><option>currency</option><option>calendar</option><option>dateTimeField</option></select>
                </Field>
            </div>
        </Panel>

        <Panel title="Results" flush>
            <template #actions><CopyButton :text="allText" label="Copy all" /></template>
            <div class="overflow-x-auto">
                <table class="w-full text-left text-sm">
                    <thead class="bg-subtle text-xs text-muted">
                        <tr><th class="px-4 py-2 font-medium">Locale</th><th class="px-4 py-2 font-medium">Output</th><th class="w-px px-2" /></tr>
                    </thead>
                    <tbody>
                        <tr v-for="r in rows" :key="r.locale" class="border-t border-line align-top">
                            <td class="whitespace-nowrap px-4 py-2">
                                <div class="font-mono">{{ r.locale }}</div>
                                <div class="text-xs text-muted">{{ r.name }}</div>
                            </td>
                            <td class="whitespace-pre-wrap px-4 py-2" :class="r.error ? 'text-danger' : 'text-fg'" :dir="r.error ? 'ltr' : 'auto'">{{ r.out }}</td>
                            <td class="px-2 py-1.5"><CopyButton v-if="!r.error" :text="r.out" icon-only /></td>
                        </tr>
                        <tr v-if="!rows.length"><td colspan="3" class="px-4 py-6 text-center text-muted">Add at least one locale.</td></tr>
                    </tbody>
                </table>
            </div>
        </Panel>

        <Panel title="Code" flush>
            <template #actions><CopyButton :text="code" /></template>
            <CodeBlock :code="code" language="javascript" />
        </Panel>
    </ToolPage>
</template>
