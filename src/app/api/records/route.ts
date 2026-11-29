import { getRun, listRuns } from "@/lib/db";

// GET /api/records             -> all runs, newest first (for the dropdown)
// GET /api/records?runId=<id>  -> every model result of one run (to repopulate the UI)
export async function GET(request: Request) {
    try {
        const runId = new URL(request.url).searchParams.get("runId");

        if (runId) {
            const records = await getRun(runId);
            if (records.length === 0) {
                return Response.json({ error: `Run ${runId} not found` }, { status: 404 });
            }
            return Response.json({ runId, records });
        }

        return Response.json({ runs: await listRuns() });
    } catch (error) {
        return Response.json(
            { error: error instanceof Error ? error.message : "Unknown error" },
            { status: 500 }
        );
    }
}
