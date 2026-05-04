import cron from "node-cron";
import { logger } from "./logger";
import { runWorkflow } from "../routes/executions";

const FAMILY_WORKFLOW_ID = 6;

let scheduledTask: cron.ScheduledTask | null = null;

export function startScheduler() {
  if (scheduledTask) {
    logger.warn("Scheduler already running, skipping duplicate start");
    return;
  }

  scheduledTask = cron.schedule("0 16 * * 1-5", async () => {
    const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" });
    logger.info({ workflowId: FAMILY_WORKFLOW_ID, day }, "Cron: starting daily Pronote workflow");

    try {
      const result = await runWorkflow(FAMILY_WORKFLOW_ID);
      logger.info(
        { executionId: result.id, status: result.status, duration: result.duration },
        "Cron: workflow completed",
      );
    } catch (err) {
      logger.error({ err, workflowId: FAMILY_WORKFLOW_ID }, "Cron: workflow execution failed");
    }
  }, {
    timezone: "Europe/Luxembourg",
  });

  logger.info("Scheduler started: Pronote Famille workflow runs Mon-Fri at 16:00 (Europe/Luxembourg)");
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    logger.info("Scheduler stopped");
  }
}
