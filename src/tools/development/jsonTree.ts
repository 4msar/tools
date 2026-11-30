import type { InjectionKey, Ref } from "vue";

export interface TreeCtx {
    open: Set<string>;
    toggle: (path: string) => void;
    query: Ref<string>;
    matches: Ref<Set<string>>;
    ancestors: Ref<Set<string>>;
    visible: (path: string) => boolean;
    selected: Ref<string>;
    select: (path: string, value: unknown) => void;
}

export const TREE_KEY: InjectionKey<TreeCtx> = Symbol("json-tree");

const IDENT = /^[A-Za-z_$][\w$]*$/;

/** JavaScript-style accessor path, e.g. $.users[0]["first name"]. */
export function childPath(parent: string, key: string | number): string {
    if (typeof key === "number") return `${parent}[${key}]`;
    return IDENT.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

/** Walks the document and returns every path whose key or primitive value contains the query. */
export function search(root: unknown, query: string): { matches: Set<string>; ancestors: Set<string> } {
    const q = query.toLowerCase();
    const matches = new Set<string>();
    const ancestors = new Set<string>();
    const walk = (v: unknown, path: string, key: string | number | undefined, chain: string[]): void => {
        let hit = key !== undefined && String(key).toLowerCase().includes(q);
        if (v !== null && typeof v === "object") {
            const next = [...chain, path];
            if (Array.isArray(v)) v.forEach((c, i) => walk(c, childPath(path, i), i, next));
            else for (const [k, c] of Object.entries(v)) walk(c, childPath(path, k), k, next);
        } else if (!hit) {
            hit = String(v).toLowerCase().includes(q);
        }
        if (hit) {
            matches.add(path);
            for (const a of chain) ancestors.add(a);
        }
    };
    walk(root, "$", undefined, []);
    return { matches, ancestors };
}

/** All container paths up to the given depth (Infinity for all). */
export function containerPaths(root: unknown, maxDepth = Infinity): string[] {
    const out: string[] = [];
    const walk = (v: unknown, path: string, d: number) => {
        if (v === null || typeof v !== "object" || d > maxDepth) return;
        out.push(path);
        if (Array.isArray(v)) v.forEach((c, i) => walk(c, childPath(path, i), d + 1));
        else for (const [k, c] of Object.entries(v)) walk(c, childPath(path, k), d + 1);
    };
    walk(root, "$", 0);
    return out;
}

export function stats(root: unknown) {
    let nodes = 0, depth = 0;
    const walk = (v: unknown, d: number) => {
        nodes++;
        depth = Math.max(depth, d);
        if (v !== null && typeof v === "object") for (const c of Object.values(v)) walk(c, d + 1);
    };
    walk(root, 0);
    return { nodes, depth };
}
