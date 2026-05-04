import { Router, type IRouter } from "express";
import { eq, sql, gte, desc, and } from "drizzle-orm";
import { db, workflowsTable, executionsTable } from "@workspace/db";
import {
  GetDashboardSummaryResponse,
  GetRecentActivityQueryParams,
  GetRecentActivityResponse,
  GetExecutionStatsQueryParams,
  GetExecutionStatsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res) => {
  const [totalWorkflows] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workflowsTable);

  const [activeWorkflows] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workflowsTable)
    .where(eq(workflowsTable.status, "active"));

  const [totalExecutions] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable);

  const [successfulExecutions] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(eq(executionsTable.status, "success"));

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [executionsToday] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(gte(executionsTable.startedAt, today));

  const [failuresToday] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(and(gte(executionsTable.startedAt, today), eq(executionsTable.status, "failed")));

  const total = totalExecutions?.count ?? 0;
  const successful = successfulExecutions?.count ?? 0;
  const successRate = total > 0 ? (successful / total) * 100 : 0;

  const data = GetDashboardSummaryResponse.parse({
    totalWorkflows: totalWorkflows?.count ?? 0,
    activeWorkflows: activeWorkflows?.count ?? 0,
    totalExecutions: total,
    successRate: Math.round(successRate * 10) / 10,
    executionsToday: executionsToday?.count ?? 0,
    failuresToday: failuresToday?.count ?? 0,
  });

  res.json(data);
});

router.get("/dashboard/recent-activity", async (req, res) => {
  const query = GetRecentActivityQueryParams.parse(req.query);
  const limit = query.limit ?? 10;

  const recentExecutions = await db
    .select({
      execution: executionsTable,
      workflowName: workflowsTable.name,
    })
    .from(executionsTable)
    .leftJoin(workflowsTable, eq(executionsTable.workflowId, workflowsTable.id))
    .orderBy(desc(executionsTable.startedAt))
    .limit(limit);

  const activities = recentExecutions.map((e, idx) => {
    let type: string;
    let message: string;
    const wName = e.workflowName ?? "Unknown";

    if (e.execution.status === "success") {
      type = "execution_completed";
      message = `Workflow "${wName}" completed successfully`;
    } else if (e.execution.status === "failed") {
      type = "execution_failed";
      message = `Workflow "${wName}" failed: ${e.execution.error ?? "Unknown error"}`;
    } else if (e.execution.status === "running") {
      type = "execution_started";
      message = `Workflow "${wName}" started executing`;
    } else {
      type = "execution_started";
      message = `Workflow "${wName}" is pending`;
    }

    return {
      id: e.execution.id,
      type,
      message,
      workflowId: e.execution.workflowId,
      workflowName: wName,
      timestamp: e.execution.startedAt.toISOString(),
    };
  });

  const data = GetRecentActivityResponse.parse(activities);
  res.json(data);
});

router.get("/dashboard/execution-stats", async (req, res) => {
  const query = GetExecutionStatsQueryParams.parse(req.query);
  const days = query.days ?? 7;

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  startDate.setHours(0, 0, 0, 0);

  const stats = await db
    .select({
      date: sql<string>`TO_CHAR(${executionsTable.startedAt}, 'YYYY-MM-DD')`,
      total: sql<number>`count(*)::int`,
      success: sql<number>`count(*) FILTER (WHERE ${executionsTable.status} = 'success')::int`,
      failed: sql<number>`count(*) FILTER (WHERE ${executionsTable.status} = 'failed')::int`,
    })
    .from(executionsTable)
    .where(gte(executionsTable.startedAt, startDate))
    .groupBy(sql`TO_CHAR(${executionsTable.startedAt}, 'YYYY-MM-DD')`)
    .orderBy(sql`TO_CHAR(${executionsTable.startedAt}, 'YYYY-MM-DD')`);

  const allDates: Array<{ date: string; total: number; success: number; failed: number }> = [];
  for (let i = 0; i <= days; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split("T")[0];
    const existing = stats.find((s) => s.date === dateStr);
    allDates.push({
      date: dateStr,
      total: existing?.total ?? 0,
      success: existing?.success ?? 0,
      failed: existing?.failed ?? 0,
    });
  }

  const data = GetExecutionStatsResponse.parse(allDates);
  res.json(data);
});

export default router;
