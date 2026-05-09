import cron from "node-cron";
import { and, eq, gte } from "drizzle-orm";
import { db, workflowsTable, executionsTable } from "@workspace/db";
import { logger } from "./logger";
import { runWorkflow } from "../routes/executions";

let weekdayTask: ReturnType<typeof cron.schedule> | null = null;
let weekendTask: ReturnType<typeof cron.schedule> | null = null;

const WEEKEND_WORKFLOW_NAME_PREFIX = "Tips Weekend";

function isWeekendWorkflow(name: string): boolean {
  return name.startsWith(WEEKEND_WORKFLOW_NAME_PREFIX);
}

async function runAllActiveWorkflows(reason: string, kind: "weekday" | "weekend") {
  const allActive = await db
    .select({ id: workflowsTable.id, name: workflowsTable.name })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  const activeWorkflows = allActive.filter((w) =>
    kind === "weekend" ? isWeekendWorkflow(w.name) : !isWeekendWorkflow(w.name),
  );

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

  let kind: "weekday" | "weekend";
  if (day >= 1 && day <= 5 && hour >= 18 && hour < 22) {
    kind = "weekday";
  } else if ((day === 6 || day === 0) && hour >= 11 && hour < 22) {
    kind = "weekend";
  } else {
    return;
  }

  const startOfDayLux = new Date(luxNow);
  startOfDayLux.setHours(0, 0, 0, 0);
  const offsetMs = luxNow.getTime() - new Date().getTime();
  const startOfDayUtc = new Date(startOfDayLux.getTime() - offsetMs);

  const allActive = await db
    .select({ id: workflowsTable.id, name: workflowsTable.name })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  const activeWorkflows = allActive.filter((w) =>
    kind === "weekend" ? isWeekendWorkflow(w.name) : !isWeekendWorkflow(w.name),
  );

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
  if (weekdayTask || weekendTask) {
    logger.warn("Scheduler already running, skipping duplicate start");
    return;
  }

  weekdayTask = cron.schedule(
    "0 18 * * 1-5",
    () => {
      const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" });
      logger.info({ day }, "Cron: weekday 18:00 trigger");
      runAllActiveWorkflows("cron-weekday-18h", "weekday").catch((err) =>
        logger.error({ err }, "Cron: top-level failure"),
      );
    },
    { timezone: "Europe/Luxembourg" },
  );

  weekendTask = cron.schedule(
    "0 11 * * 6,0",
    () => {
      const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" });
      logger.info({ day }, "Cron: weekend 11:00 trigger");
      runAllActiveWorkflows("cron-weekend-11h", "weekend").catch((err) =>
        logger.error({ err }, "Cron: top-level failure"),
      );
    },
    { timezone: "Europe/Luxembourg" },
  );

  logger.info("Scheduler started: weekdays 18:00 (Pronote), weekends 11:00 (tips) — Europe/Luxembourg");

  catchUpIfMissed().catch((err) => logger.error({ err }, "Catch-up: top-level failure"));
}

export function stopScheduler() {
  if (weekdayTask) {
    weekdayTask.stop();
    weekdayTask = null;
  }
  if (weekendTask) {
    weekendTask.stop();
    weekendTask = null;
  }
  logger.info("Scheduler stopped");
}
