import { Router, type IRouter } from "express";
import { eq, and, desc, sql, gte } from "drizzle-orm";
import { db, executionsTable, executionLogsTable, workflowsTable, workflowStepsTable } from "@workspace/db";
import {
  ExecuteWorkflowParams,
  ListExecutionsQueryParams,
  ListExecutionsResponse,
  GetExecutionParams,
  GetExecutionResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.post("/workflows/:workflowId/execute", async (req, res) => {
  const params = ExecuteWorkflowParams.parse({ workflowId: Number(req.params.workflowId) });

  const [workflow] = await db
    .select()
    .from(workflowsTable)
    .where(eq(workflowsTable.id, params.workflowId));

  if (!workflow) {
    res.status(404).json({ message: "Workflow not found" });
    return;
  }

  const steps = await db
    .select()
    .from(workflowStepsTable)
    .where(eq(workflowStepsTable.workflowId, params.workflowId))
    .orderBy(workflowStepsTable.order);

  const startTime = new Date();

  const [execution] = await db
    .insert(executionsTable)
    .values({
      workflowId: params.workflowId,
      status: "running",
      mode: workflow.executionMode === "both" ? "server" : (workflow.executionMode as "server" | "client"),
    })
    .returning();

  const logs = [];
  let hasError = false;

  for (const step of steps) {
    const stepStart = new Date();
    try {
      const [log] = await db
        .insert(executionLogsTable)
        .values({
          executionId: execution.id,
          stepId: step.id,
          stepLabel: step.label,
          status: "success",
          output: { message: `Step "${step.label}" (${step.type}) completed successfully` },
          completedAt: new Date(),
        })
        .returning();
      logs.push(log);
    } catch (err) {
      hasError = true;
      const [log] = await db
        .insert(executionLogsTable)
        .values({
          executionId: execution.id,
          stepId: step.id,
          stepLabel: step.label,
          status: "failed",
          error: err instanceof Error ? err.message : "Unknown error",
          completedAt: new Date(),
        })
        .returning();
      logs.push(log);
      break;
    }
  }

  const endTime = new Date();
  const duration = endTime.getTime() - startTime.getTime();

  const [updatedExecution] = await db
    .update(executionsTable)
    .set({
      status: hasError ? "failed" : "success",
      completedAt: endTime,
      duration,
    })
    .where(eq(executionsTable.id, execution.id))
    .returning();

  await db
    .update(workflowsTable)
    .set({ lastRunAt: endTime, updatedAt: endTime })
    .where(eq(workflowsTable.id, params.workflowId));

  res.status(201).json({
    id: updatedExecution.id,
    workflowId: updatedExecution.workflowId,
    workflowName: workflow.name,
    status: updatedExecution.status,
    mode: updatedExecution.mode,
    startedAt: updatedExecution.startedAt.toISOString(),
    completedAt: updatedExecution.completedAt?.toISOString() ?? null,
    duration: updatedExecution.duration ?? null,
    error: updatedExecution.error ?? null,
  });
});

router.get("/executions", async (req, res) => {
  const query = ListExecutionsQueryParams.parse(req.query);

  const conditions = [];
  if (query.workflowId) {
    conditions.push(eq(executionsTable.workflowId, query.workflowId));
  }
  if (query.status) {
    conditions.push(eq(executionsTable.status, query.status));
  }

  const executions = await db
    .select({
      execution: executionsTable,
      workflowName: workflowsTable.name,
    })
    .from(executionsTable)
    .leftJoin(workflowsTable, eq(executionsTable.workflowId, workflowsTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(executionsTable.startedAt))
    .limit(query.limit ?? 20);

  const data = ListExecutionsResponse.parse(
    executions.map((e) => ({
      id: e.execution.id,
      workflowId: e.execution.workflowId,
      workflowName: e.workflowName ?? "Unknown",
      status: e.execution.status,
      mode: e.execution.mode,
      startedAt: e.execution.startedAt.toISOString(),
      completedAt: e.execution.completedAt?.toISOString() ?? null,
      duration: e.execution.duration ?? null,
      error: e.execution.error ?? null,
    }))
  );

  res.json(data);
});

router.get("/executions/:executionId", async (req, res) => {
  const params = GetExecutionParams.parse({ executionId: Number(req.params.executionId) });

  const [result] = await db
    .select({
      execution: executionsTable,
      workflowName: workflowsTable.name,
    })
    .from(executionsTable)
    .leftJoin(workflowsTable, eq(executionsTable.workflowId, workflowsTable.id))
    .where(eq(executionsTable.id, params.executionId));

  if (!result) {
    res.status(404).json({ message: "Execution not found" });
    return;
  }

  const logs = await db
    .select()
    .from(executionLogsTable)
    .where(eq(executionLogsTable.executionId, params.executionId))
    .orderBy(executionLogsTable.startedAt);

  const data = GetExecutionResponse.parse({
    id: result.execution.id,
    workflowId: result.execution.workflowId,
    workflowName: result.workflowName ?? "Unknown",
    status: result.execution.status,
    mode: result.execution.mode,
    startedAt: result.execution.startedAt.toISOString(),
    completedAt: result.execution.completedAt?.toISOString() ?? null,
    duration: result.execution.duration ?? null,
    error: result.execution.error ?? null,
    logs: logs.map((l) => ({
      id: l.id,
      executionId: l.executionId,
      stepId: l.stepId,
      stepLabel: l.stepLabel,
      status: l.status,
      output: l.output ?? null,
      error: l.error ?? null,
      startedAt: l.startedAt.toISOString(),
      completedAt: l.completedAt?.toISOString() ?? null,
    })),
  });

  res.json(data);
});

export default router;
