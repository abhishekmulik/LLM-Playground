import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// A tiny JSON-file "database" for prompt run logs.
// All records live in data/records.json at the project root.

const DB_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DB_DIR, "records.json");

export type RunRecord = {
    id: string;
    // Groups the per-model results of one "Generate response" click.
    runId: string;
    prompt: string;
    modelId: string;
    model: string;
    // null when the model doesn't accept temperature (Claude models).
    temperature: number | null;
    maxToken: number;
    text: string | null;
    inputTokens: number;
    outputTokens: number;
    estimatedCost: number;
    latencyMs: number;
    timeStamp: string;
};

export type NewRunRecord = Omit<RunRecord, "id">;

export type RunSummary = {
    runId: string;
    promptPreview: string;
    timeStamp: string;
    records: RunRecord[];
};

type DbShape = { records: RunRecord[] };

async function readDb(): Promise<DbShape> {
    try {
        const raw = await readFile(DB_FILE, "utf8");
        const parsed = JSON.parse(raw) as Partial<DbShape>;
        return { records: Array.isArray(parsed.records) ? parsed.records : [] };
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return { records: [] };
        }
        throw error;
    }
}

// Write to a temp file, then rename over the real file, so a crash mid-write
// can't leave a half-written (corrupt) records.json behind.
async function writeDb(db: DbShape): Promise<void> {
    await mkdir(DB_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
    await rename(tmp, DB_FILE);
}

// Serialize read-modify-write cycles. When several models are generated in
// parallel, their saves would otherwise race and overwrite each other.
let writeQueue: Promise<unknown> = Promise.resolve();

function withLock<T>(task: () => Promise<T>): Promise<T> {
    const next = writeQueue.then(task, task);
    writeQueue = next.catch(() => undefined);
    return next;
}

export function saveRecord(input: NewRunRecord): Promise<RunRecord> {
    return withLock(async () => {
        const db = await readDb();
        const record: RunRecord = { id: randomUUID(), ...input };
        db.records.push(record);
        await writeDb(db);
        return record;
    });
}

export async function listRecords(): Promise<RunRecord[]> {
    const { records } = await readDb();
    return records;
}

// Runs grouped by runId, newest first. Feeds the "View previous records"
// dropdown: each option shows the first 50 characters of the prompt.
export async function listRuns(): Promise<RunSummary[]> {
    const records = await listRecords();
    const runs = new Map<string, RunSummary>();

    for (const record of records) {
        const run = runs.get(record.runId);
        if (run) {
            run.records.push(record);
            if (record.timeStamp > run.timeStamp) run.timeStamp = record.timeStamp;
        } else {
            runs.set(record.runId, {
                runId: record.runId,
                promptPreview: record.prompt.slice(0, 50),
                timeStamp: record.timeStamp,
                records: [record],
            });
        }
    }

    return [...runs.values()].sort((a, b) => b.timeStamp.localeCompare(a.timeStamp));
}

export async function getRun(runId: string): Promise<RunRecord[]> {
    const records = await listRecords();
    return records.filter(record => record.runId === runId);
}
