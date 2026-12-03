// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// Picks which columns a view uses: the title, a status to group by, a date to place on a calendar.

import type { EntityMeta, FieldMeta, Row } from "../generated/runtime";

const STATUS_NAME = /(^|_)(status|state|stage|phase|step|priority|outcome|decision)$/i;
const CATEGORY_NAME = /(type|kind|category|group|class|level|department|team|location|warehouse|region)$/i;
const DATE_FIRST = /(due|deadline|expires?|starts?|begins?|scheduled|event|when)/i;
const DATE_NAMED = /(date|day|on|at|from|until|to)$/i;
const SYSTEM_DATE = /^(created|updated|modified|changed|inserted|deleted)(at|on|date|time)?$/i;

/** Columns a person reads: not the database key, not long text. */
export function visibleFields(meta: EntityMeta): FieldMeta[] {
    return meta.fields.filter((f) => !(f.key && f.readOnly) && f.name !== "user_id");
}

export function titleField(meta: EntityMeta): FieldMeta | undefined {
    return (
        meta.fields.find((f) => f.name === meta.display && !f.key) ??
        meta.fields.find((f) => f.kind === "text" && !f.key && !f.references) ??
        meta.fields.find((f) => !f.key)
    );
}

/**
 * A column to group rows by, for the board: a status-like text column, else a category, else a
 * yes/no column (Open and Done).
 */
export function statusField(meta: EntityMeta): FieldMeta | undefined {
    const text = meta.fields.filter(
        (f) => f.kind === "text" && !f.key && !f.references && (f.maxLength ?? 50) <= 60,
    );
    return (
        text.find((f) => STATUS_NAME.test(f.name)) ??
        text.find((f) => CATEGORY_NAME.test(f.name)) ??
        meta.fields.find((f) => f.kind === "boolean" && !f.readOnly)
    );
}

/**
 * A column to place rows on the calendar and to find what is late: a due or start date first,
 * then other dates, and system dates (CreatedAt) last.
 */
export function dateField(meta: EntityMeta): FieldMeta | undefined {
    const rank = (f: FieldMeta) =>
        SYSTEM_DATE.test(f.name) ? 3 : DATE_FIRST.test(f.name) ? 0 : DATE_NAMED.test(f.name) ? 1 : 2;
    const dates = meta.fields.filter((f) => f.kind === "date" || f.kind === "datetime");
    return [...dates].sort((a, b) => rank(a) - rank(b))[0];
}

/** Numbers worth adding up: not keys, not references. */
export function numberFields(meta: EntityMeta): FieldMeta[] {
    return meta.fields.filter(
        (f) => (f.kind === "integer" || f.kind === "decimal") && !f.key && !f.references,
    );
}

/** A short line under the title: up to two more columns. */
export function secondaryFields(meta: EntityMeta, skip: (FieldMeta | undefined)[]): FieldMeta[] {
    const skipped = new Set(skip.filter(Boolean).map((f) => f!.name));
    return visibleFields(meta)
        .filter((f) => !skipped.has(f.name) && f.kind !== "longtext" && f.kind !== "boolean")
        .slice(0, 2);
}

export function dateOf(row: Row, field: FieldMeta | undefined): Date | undefined {
    const value = field ? row[field.name] : undefined;
    if (value === null || value === undefined || value === "") {
        return undefined;
    }
    const text = String(value);
    const date = new Date(field!.kind === "date" ? `${text.slice(0, 10)}T00:00:00` : text);
    return Number.isNaN(date.getTime()) ? undefined : date;
}

export function sameDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

/** The group a row falls in on the board. */
export function groupOf(row: Row, field: FieldMeta): string {
    const value = row[field.name];
    if (field.kind === "boolean") {
        return value ? "Done" : "Open";
    }
    return value === null || value === undefined || value === "" ? "None" : String(value);
}

/** The value to save when a card moves to a group. */
export function valueForGroup(field: FieldMeta, group: string): unknown {
    if (field.kind === "boolean") {
        return group === "Done";
    }
    return group === "None" ? null : group;
}

const ORDER_HINTS = [
    /^(new|draft|todo|to do|open|backlog|requested|submitted|pending|planned)$/i,
    /^(waiting|review|in review|on hold|blocked|approval|awaiting)/i,
    /^(in progress|active|doing|started|checked out|out|working|scheduled)$/i,
    /^(done|closed|complete|completed|approved|returned|resolved|shipped|paid|finished)$/i,
    /^(rejected|cancelled|canceled|declined|lost|failed|archived)$/i,
];

/** Board columns in a natural order: new work first, finished and rejected last. */
export function orderGroups(groups: string[]): string[] {
    const rank = (g: string) => {
        const i = ORDER_HINTS.findIndex((re) => re.test(g.trim()));
        return i < 0 ? 2.5 : i;
    };
    return [...groups].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const TONES = ["--k-blue", "--k-violet", "--k-teal", "--k-pink", "--k-amber", "--k-slate"];

/** A color for a status or category value, the same each time. */
export function toneOf(value: string): string {
    const v = value.trim().toLowerCase();
    if (/^(done|complete|completed|approved|returned|resolved|active|paid|yes|in stock|available)/.test(v)) {
        return "var(--k-green)";
    }
    if (/^(rejected|cancelled|canceled|declined|overdue|failed|blocked|lost|out of stock)/.test(v)) {
        return "var(--k-red)";
    }
    if (/^(pending|waiting|submitted|review|in review|on hold|low|awaiting|draft)/.test(v)) {
        return "var(--k-amber)";
    }
    if (/^(new|open|in progress|checked out|out|scheduled|started|todo|to do)/.test(v)) {
        return "var(--k-blue)";
    }
    if (v === "none") {
        return "var(--k-slate)";
    }
    let hash = 0;
    for (const ch of v) {
        hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    }
    return `var(${TONES[Math.abs(hash) % TONES.length]})`;
}

/** Two letters for the app's logo: "EC" from "equipment-checkout". */
export function initials(text: string): string {
    const words = text
        .replace(/[-_]+/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .split(/\s+/)
        .filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : text.slice(0, 2)).toUpperCase();
}
