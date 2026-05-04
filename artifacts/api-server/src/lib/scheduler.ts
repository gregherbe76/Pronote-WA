import cron from "node-cron";
import { eq } from "drizzle-orm";
import { db, workflowsTable } from "@workspace/db";
import { logger } from "./logger";
import { runWorkflow } from "../routes/executions";

let scheduledTask: cron.ScheduledTask | null = null;

export function startScheduler() {
  if (scheduledTask) {
    logger.warn("Scheduler already running, skipping duplicate start");
    return;
  }

  scheduledTask = cron.schedule("0 18 * * 1-5", async () => {
    const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" });
    logger.info({ day }, "Cron: running all active workflows");

    const activeWorkflows = await db
      .select({ id: workflowsTable.id, name: workflowsTable.name })
      .from(workflowsTable)
      .where(eq(workflowsTable.status, "active"));

    for (const wf of activeWorkflows) {
      try {
        logger.info({ workflowId: wf.id, name: wf.name }, "Cron: starting workflow");
        const result = await runWorkflow(wf.id);
        logger.info(
          { workflowId: wf.id, executionId: result.id, status: result.status, duration: result.duration },
          "Cron: workflow completed",
        );
      } catch (err) {
        logger.error({ err, workflowId: wf.id, name: wf.name }, "Cron: workflow execution failed");
      }
    }

    logger.info({ count: activeWorkflows.length }, "Cron: all workflows processed");
  }, {
    timezone: "Europe/Luxembourg",
  });

  logger.info("Scheduler started: all active workflows run Mon-Fri at 18:00 (Europe/Luxembourg)");
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    logger.info("Scheduler stopped");
  }
}
