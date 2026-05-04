import { Router, type IRouter } from "express";
import { eq, sql, desc, and, gte, inArray } from "drizzle-orm";
import { db, workflowsTable, workflowStepsTable, executionsTable } from "@workspace/db";
import {
  ListWorkflowsQueryParams,
  ListWorkflowsResponse,
  CreateWorkflowBody,
  GetWorkflowParams,
  GetWorkflowResponse,
  UpdateWorkflowParams,
  UpdateWorkflowBody,
  UpdateWorkflowResponse,
  DeleteWorkflowParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/workflows", async (req, res) => {
  const query = ListWorkflowsQueryParams.parse(req.query);

  const conditions = [];
  if (query.status) {
    conditions.push(eq(workflowsTable.status, query.status));
  }

  const workflows = await db
    .select()
    .from(workflowsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(workflowsTable.updatedAt));

  const workflowIds = workflows.map((w) => w.id);

  const stepCounts = workflowIds.length > 0
    ? await db
        .select({
          workflowId: workflowStepsTable.workflowId,
          count: sql<number>`count(*)::int`,
        })
        .from(workflowStepsTable)
        .where(inArray(workflowStepsTable.workflowId, workflowIds))
        .groupBy(workflowStepsTable.workflowId)
    : [];

  const execCounts = workflowIds.length > 0
    ? await db
        .select({
          workflowId: executionsTable.workflowId,
          success: sql<number>`count(*) FILTER (WHERE ${executionsTable.status} = 'success')::int`,
          failed: sql<number>`count(*) FILTER (WHERE ${executionsTable.status} = 'failed')::int`,
        })
        .from(executionsTable)
        .where(inArray(executionsTable.workflowId, workflowIds))
        .groupBy(executionsTable.workflowId)
    : [];

  const stepMap = new Map(stepCounts.map((s) => [s.workflowId, s.count]));
  const execMap = new Map(execCounts.map((e) => [e.workflowId, e]));

  const result = workflows.map((w) => {
    const exec = execMap.get(w.id);
    return {
      id: w.id,
      name: w.name,
      description: w.description,
      status: w.status,
      executionMode: w.executionMode,
      schedule: w.schedule ?? null,
      lastRunAt: w.lastRunAt?.toISOString() ?? null,
      stepCount: stepMap.get(w.id) ?? 0,
      successCount: exec?.success ?? 0,
      failureCount: exec?.failed ?? 0,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    };
  });

  const data = ListWorkflowsResponse.parse(result);
  res.json(data);
});

router.post("/workflows", async (req, res) => {
  const body = CreateWorkflowBody.parse(req.body);

  const [workflow] = await db
    .insert(workflowsTable)
    .values({
      name: body.name,
      description: body.description,
      executionMode: body.executionMode ?? "server",
    })
    .returning();

  res.status(201).json({
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    executionMode: workflow.executionMode,
    schedule: workflow.schedule ?? null,
    lastRunAt: workflow.lastRunAt?.toISOString() ?? null,
    stepCount: 0,
    successCount: 0,
    failureCount: 0,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  });
});

router.get("/workflows/:workflowId", async (req, res) => {
  const params = GetWorkflowParams.parse({ workflowId: Number(req.params.workflowId) });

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

  const [successCountResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(and(eq(executionsTable.workflowId, workflow.id), eq(executionsTable.status, "success")));

  const [failureCountResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(and(eq(executionsTable.workflowId, workflow.id), eq(executionsTable.status, "failed")));

  const data = GetWorkflowResponse.parse({
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    executionMode: workflow.executionMode,
    schedule: workflow.schedule ?? null,
    lastRunAt: workflow.lastRunAt?.toISOString() ?? null,
    stepCount: steps.length,
    successCount: successCountResult?.count ?? 0,
    failureCount: failureCountResult?.count ?? 0,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
    steps: steps.map((s) => ({
      id: s.id,
      workflowId: s.workflowId,
      type: s.type,
      label: s.label,
      config: s.config,
      position: { x: s.positionX, y: s.positionY },
      order: s.order,
      parentStepId: s.parentStepId ?? null,
      createdAt: s.createdAt.toISOString(),
    })),
  });

  res.json(data);
});

router.put("/workflows/:workflowId", async (req, res) => {
  const params = UpdateWorkflowParams.parse({ workflowId: Number(req.params.workflowId) });
  const body = UpdateWorkflowBody.parse(req.body);

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (body.name !== undefined) updates.name = body.name;
  if (body.description !== undefined) updates.description = body.description;
  if (body.status !== undefined) updates.status = body.status;
  if (body.executionMode !== undefined) updates.executionMode = body.executionMode;
  if (body.schedule !== undefined) updates.schedule = body.schedule;

  const [workflow] = await db
    .update(workflowsTable)
    .set(updates)
    .where(eq(workflowsTable.id, params.workflowId))
    .returning();

  if (!workflow) {
    res.status(404).json({ message: "Workflow not found" });
    return;
  }

  const [stepCountResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workflowStepsTable)
    .where(eq(workflowStepsTable.workflowId, workflow.id));

  const [successCountResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(and(eq(executionsTable.workflowId, workflow.id), eq(executionsTable.status, "success")));

  const [failureCountResult] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(executionsTable)
    .where(and(eq(executionsTable.workflowId, workflow.id), eq(executionsTable.status, "failed")));

  const data = UpdateWorkflowResponse.parse({
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    executionMode: workflow.executionMode,
    schedule: workflow.schedule ?? null,
    lastRunAt: workflow.lastRunAt?.toISOString() ?? null,
    stepCount: stepCountResult?.count ?? 0,
    successCount: successCountResult?.count ?? 0,
    failureCount: failureCountResult?.count ?? 0,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  });

  res.json(data);
});

router.post("/workflows/:workflowId/duplicate", async (req, res) => {
  const workflowId = Number(req.params.workflowId);
  const newName = typeof req.body?.name === "string" ? req.body.name : undefined;

  const [original] = await db
    .select()
    .from(workflowsTable)
    .where(eq(workflowsTable.id, workflowId));

  if (!original) {
    res.status(404).json({ message: "Workflow not found" });
    return;
  }

  const [newWorkflow] = await db
    .insert(workflowsTable)
    .values({
      name: newName || `${original.name} (copie)`,
      description: original.description,
      executionMode: original.executionMode,
      status: "draft",
    })
    .returning();

  const steps = await db
    .select()
    .from(workflowStepsTable)
    .where(eq(workflowStepsTable.workflowId, workflowId))
    .orderBy(workflowStepsTable.order);

  for (const step of steps) {
    await db.insert(workflowStepsTable).values({
      workflowId: newWorkflow.id,
      type: step.type,
      label: step.label,
      config: step.config,
      order: step.order,
      positionX: step.positionX,
      positionY: step.positionY,
    });
  }

  res.status(201).json({
    id: newWorkflow.id,
    name: newWorkflow.name,
    description: newWorkflow.description,
    status: newWorkflow.status,
    executionMode: newWorkflow.executionMode,
    schedule: newWorkflow.schedule ?? null,
    lastRunAt: null,
    stepCount: steps.length,
    successCount: 0,
    failureCount: 0,
    createdAt: newWorkflow.createdAt.toISOString(),
    updatedAt: newWorkflow.updatedAt.toISOString(),
  });
});

router.delete("/workflows/:workflowId", async (req, res) => {
  const params = DeleteWorkflowParams.parse({ workflowId: Number(req.params.workflowId) });

  await db.delete(workflowsTable).where(eq(workflowsTable.id, params.workflowId));
  res.status(204).send();
});

export default router;
