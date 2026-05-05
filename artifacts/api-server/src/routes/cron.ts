import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, workflowsTable } from "@workspace/db";
import { runWorkflow } from "./executions";

const router: IRouter = Router();

router.post("/cron/run", async (req, res) => {
  const expected = process.env["CRON_SECRET"];
  const provided = req.header("x-cron-secret") || (req.query["secret"] as string | undefined);

  if (!expected) {
    res.status(500).json({ error: "CRON_SECRET not configured on server" });
    return;
  }
  if (provided !== expected) {
    req.log.warn("Cron run rejected: invalid secret");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const day = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    timeZone: "Europe/Luxembourg",
  });
  req.log.info({ day }, "Cron HTTP trigger: running all active workflows");

  const activeWorkflows = await db
    .select({ id: workflowsTable.id, name: workflowsTable.name })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  res.json({
    triggered: true,
    day,
    workflows: activeWorkflows.map((w) => ({ id: w.id, name: w.name })),
    count: activeWorkflows.length,
  });

  for (const wf of activeWorkflows) {
    try {
      req.log.info({ workflowId: wf.id, name: wf.name }, "Cron: starting workflow");
      const result = await runWorkflow(wf.id);
      req.log.info(
        { workflowId: wf.id, executionId: result.id, status: result.status, duration: result.duration },
        "Cron: workflow completed",
      );
    } catch (err) {
      req.log.error({ err, workflowId: wf.id, name: wf.name }, "Cron: workflow execution failed");
    }
  }

  req.log.info({ count: activeWorkflows.length }, "Cron HTTP trigger: all workflows processed");
});

export default router;
