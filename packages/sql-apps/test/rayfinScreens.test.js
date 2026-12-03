/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const { SqlAppsEngine, generateRayfinScreens } = require("../dist/index.js");

const TEMPLATE_DIR = path.join(__dirname, "..", "templates", "stacks", "fabric-rayfin");
const GENERATED_FILES = [
    "src/generated/schema.ts",
    "src/generated/api.ts",
    "src/generated/screens.tsx",
];

const tempDirs = [];

function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sql-apps-rayfin-screens-"));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
});

/** A Rayfin app folder with entity classes and, unless told not to, the generated runtime. */
function rayfinApp(files, { runtime = true } = {}) {
    const appDir = createTempDir();
    const dataDir = path.join(appDir, "rayfin", "data");
    fs.mkdirSync(dataDir, { recursive: true });
    for (const [name, source] of Object.entries(files)) {
        fs.writeFileSync(path.join(dataDir, name), source);
    }
    if (runtime) {
        fs.mkdirSync(path.join(appDir, "src", "generated"), { recursive: true });
        fs.writeFileSync(path.join(appDir, "src", "generated", "runtime.ts"), "export {};\n");
    }
    return appDir;
}

const TICKET = `import { authenticated, boolean, date, decimal, entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class Ticket {
  @uuid() id!: string;
  @text({ min: 1, max: 200 }) Title!: string;
  @text({ optional: true }) Notes?: string;
  @int({ min: 0, max: 10 }) Priority!: number;
  @decimal() Cost!: number;
  @boolean({ default: false }) Done!: boolean;
  @date() OpenedAt!: Date;
  @uuid({ optional: true }) AgentId?: string;
  @text() user_id!: string;
}
`;

const AGENT = `import { authenticated, entity, text, uuid } from '@microsoft/rayfin-core';

@entity()
@authenticated('*')
export class Agent {
  @uuid() id!: string;
  @text({ max: 320 }) Email!: string;
  @text({ max: 100 }) Name!: string;
}
`;

suite("Rayfin generated screens", () => {
    test("writes a type, a client, and a screen for every Rayfin entity", () => {
        const appDir = rayfinApp({ "Ticket.ts": TICKET, "Agent.ts": AGENT, "schema.ts": "" });
        assert.deepEqual(generateRayfinScreens(appDir), GENERATED_FILES);
        const read = (rel) => fs.readFileSync(path.join(appDir, rel), "utf8");

        const schema = read("src/generated/schema.ts");
        assert.match(
            schema,
            /export type TicketRow = \{\n {4}id: string;\n {4}Title: string;\n {4}Notes: string \| null;\n {4}Priority: number;\n {4}Cost: number;\n {4}Done: boolean;\n {4}OpenedAt: string;\n {4}AgentId: string \| null;\n {4}user_id: string;\n\};/,
        );
        // Rayfin sets the key and the runtime fills the owner: neither is input. A default is optional.
        assert.match(
            schema,
            /export type TicketInput = \{\n {4}Title: string;\n {4}Notes\?: string \| null;\n {4}Priority: number;\n {4}Cost: number;\n {4}Done\?: boolean;\n {4}OpenedAt: string;\n {4}AgentId\?: string \| null;\n\};/,
        );
        for (const field of [
            '{ name: "id", label: "Id", kind: "guid", required: false, readOnly: true, key: true }',
            '{ name: "Title", label: "Title", kind: "text", required: true, maxLength: 200 }',
            '{ name: "Notes", label: "Notes", kind: "longtext", required: false, nullable: true }',
            '{ name: "Priority", label: "Priority", kind: "integer", required: true }',
            '{ name: "Cost", label: "Cost", kind: "decimal", required: true }',
            '{ name: "Done", label: "Done", kind: "boolean", required: false }',
            '{ name: "OpenedAt", label: "Opened at", kind: "datetime", required: true }',
            '{ name: "AgentId", label: "Agent id", kind: "guid", required: false, nullable: true }',
            '{ name: "user_id", label: "User id", kind: "longtext", required: false, readOnly: true }',
        ]) {
            assert.ok(schema.includes(field), `schema.ts has ${field}`);
        }
        assert.match(
            schema,
            /name: "Ticket",\n {4}label: "Ticket",\n {4}path: "\/Ticket",\n {4}keys: \["id"\],\n {4}display: "Title",/,
        );
        assert.match(schema, /name: "Agent",[\s\S]*display: "Name",/);

        const api = read("src/generated/api.ts");
        assert.match(
            api,
            /export const ticketApi = entityClient<TicketRow, TicketInput>\(ticketMeta\);/,
        );
        assert.match(
            api,
            /export const agentApi = entityClient<AgentRow, AgentInput>\(agentMeta\);/,
        );
        assert.match(api, /metas: \{ Agent: agentMeta, Ticket: ticketMeta \}/);
        assert.match(api, /clients: \{ Agent: agentApi, Ticket: ticketApi \}/);

        const screens = read("src/generated/screens.tsx");
        assert.match(screens, /<EntityScreen entity="Ticket" registry=\{registry\} \/>/);
        assert.match(screens, /<EntityScreen entity="Agent" registry=\{registry\} \/>/);
    });

    test("writes nothing for apps without the generated runtime", () => {
        const appDir = rayfinApp({ "Agent.ts": AGENT }, { runtime: false });
        assert.equal(generateRayfinScreens(appDir), undefined);
        assert.equal(fs.existsSync(path.join(appDir, "src", "generated")), false);
    });

    test("the template's generated files are what the generator writes for its Todo entity", () => {
        const appDir = createTempDir();
        fs.cpSync(path.join(TEMPLATE_DIR, "rayfin", "data"), path.join(appDir, "rayfin", "data"), {
            recursive: true,
        });
        fs.mkdirSync(path.join(appDir, "src", "generated"), { recursive: true });
        fs.copyFileSync(
            path.join(TEMPLATE_DIR, "src", "generated", "runtime.ts"),
            path.join(appDir, "src", "generated", "runtime.ts"),
        );
        assert.deepEqual(generateRayfinScreens(appDir), GENERATED_FILES);
        for (const rel of GENERATED_FILES) {
            assert.equal(
                fs.readFileSync(path.join(appDir, rel), "utf8"),
                fs.readFileSync(path.join(TEMPLATE_DIR, rel), "utf8").replace(/\r\n/g, "\n"),
                `${rel} is up to date in the template`,
            );
        }
        const schema = fs.readFileSync(path.join(appDir, "src", "generated", "schema.ts"), "utf8");
        assert.match(
            schema,
            /export type TodoInput = \{\n {4}title: string;\n {4}isCompleted: boolean;\n {4}createdAt: string;\n\};/,
        );
    });

    test("apply_schema regenerates the screens of a Fabric app", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "desk");
        const created = await engine.create({
            name: "desk",
            targetDir: appDir,
            stack: "fabric-rayfin",
        });
        assert.equal(created.ok, true, created.message);
        const read = (rel) => fs.readFileSync(path.join(appDir, rel), "utf8");
        assert.match(read("src/generated/screens.tsx"), /<EntityScreen entity="Todo"/);

        const ticket = {
            name: "Ticket",
            columns: [
                { name: "Title", type: "nvarchar(200)" },
                { name: "Done", type: "bit", defaultSql: "0" },
            ],
        };
        // A dry run writes nothing.
        const dryRun = await engine.applySchema({ appDir, dryRun: true, entities: [ticket] });
        assert.equal(dryRun.ok, true, dryRun.message);
        assert.deepEqual(dryRun.details.generatedFiles, []);
        assert.doesNotMatch(read("src/generated/schema.ts"), /Ticket/);

        const applied = await engine.applySchema({ appDir, entities: [ticket] });
        assert.equal(applied.ok, true, applied.message);
        assert.deepEqual(applied.details.generatedFiles, GENERATED_FILES);
        assert.match(applied.message, /list and form screen for every entity/);
        const schema = read("src/generated/schema.ts");
        assert.match(
            schema,
            /export type TicketInput = \{\n {4}Title: string;\n {4}Done\?: boolean;\n\};/,
        );
        assert.match(schema, /export type TodoRow = /);
        assert.match(read("src/generated/screens.tsx"), /<EntityScreen entity="Ticket"/);

        const dropped = await engine.applySchema({
            appDir,
            entities: [],
            dropEntities: ["Ticket"],
        });
        assert.equal(dropped.ok, true, dropped.message);
        assert.doesNotMatch(read("src/generated/schema.ts"), /Ticket/);
        assert.doesNotMatch(read("src/generated/api.ts"), /Ticket/);
    });
});
