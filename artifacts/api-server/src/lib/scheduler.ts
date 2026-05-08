import cron from "node-cron";
import { and, eq, gte } from "drizzle-orm";
import { db, workflowsTable, executionsTable } from "@workspace/db";
import { logger } from "./logger";
import { runWorkflow } from "../routes/executions";

let scheduledTask: ReturnType<typeof cron.schedule> | null = null;

async function runAllActiveWorkflows(reason: string) {
  const activeWorkflows = await db
    .select({ id: workflowsTable.id, name: workflowsTable.name })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  for (const wf of activeWorkflows) {
    try {
      logger.info({ workflowId: wf.id, name: wf.name, reason }, "Scheduler: starting workflow");
      const result = await runWorkflow(wf.id);
      logger.info(
        { workflowId: wf.id, executionId: result.id, status: result.status, duration: result.duration, reason },
        "Scheduler: workflow completed",
      );
    } catch (err) {
      logger.error({ err, workflowId: wf.id, name: wf.name, reason }, "Scheduler: workflow execution failed");
    }
  }

  logger.info({ count: activeWorkflows.length, reason }, "Scheduler: all workflows processed");
}

async function catchUpIfMissed() {
  const luxNow = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Luxembourg" }));
  const day = luxNow.getDay();
  const hour = luxNow.getHours();

  if (day < 1 || day > 5) return;
  if (hour < 18 || hour >= 22) return;

  const startOfDayLux = new Date(luxNow);
  startOfDayLux.setHours(0, 0, 0, 0);
  const offsetMs = luxNow.getTime() - new Date().getTime();
  const startOfDayUtc = new Date(startOfDayLux.getTime() - offsetMs);

  const activeWorkflows = await db
    .select({ id: workflowsTable.id, name: workflowsTable.name })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  const missed: { id: number; name: string }[] = [];
  for (const wf of activeWorkflows) {
    const todays = await db
      .select({ id: executionsTable.id })
      .from(executionsTable)
      .where(
        and(
          eq(executionsTable.workflowId, wf.id),
          gte(executionsTable.startedAt, startOfDayUtc),
        ),
      )
      .limit(1);
    if (todays.length === 0) missed.push(wf);
  }

  if (missed.length === 0) {
    logger.info({ luxHour: hour }, "Catch-up: all active workflows already ran today");
    return;
  }

  logger.warn({ luxHour: hour, missed: missed.map((w) => w.name) }, "Catch-up: missed workflows detected, running now");
  for (const wf of missed) {
    try {
      const result = await runWorkflow(wf.id);
      logger.info(
        { workflowId: wf.id, executionId: result.id, status: result.status, duration: result.duration },
        "Catch-up: workflow completed",
      );
    } catch (err) {
      logger.error({ err, workflowId: wf.id, name: wf.name }, "Catch-up: workflow execution failed");
    }
  }
}

export function startScheduler() {
  if (scheduledTask) {
    logger.warn("Scheduler already running, skipping duplicate start");
    return;
  }

  scheduledTask = cron.schedule(
    "0 18 * * 1-5",
    () => {
      const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" });
      logger.info({ day }, "Cron: 18:00 trigger");
      runAllActiveWorkflows("cron-18h").catch((err) =>
        logger.error({ err }, "Cron: top-level failure"),
      );
    },
    { timezone: "Europe/Luxembourg" },
  );

  logger.info("Scheduler started: all active workflows run Mon-Fri at 18:00 (Europe/Luxembourg)");

  catchUpIfMissed().catch((err) => logger.error({ err }, "Catch-up: top-level failure"));
}

export function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    logger.info("Scheduler stopped");
  }
}
