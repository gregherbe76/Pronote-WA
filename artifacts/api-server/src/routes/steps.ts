import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, workflowStepsTable } from "@workspace/db";
import {
  ListStepsParams,
  ListStepsResponse,
  CreateStepParams,
  CreateStepBody,
  UpdateStepParams,
  UpdateStepBody,
  UpdateStepResponse,
  DeleteStepParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/workflows/:workflowId/steps", async (req, res) => {
  const params = ListStepsParams.parse({ workflowId: Number(req.params.workflowId) });

  const steps = await db
    .select()
    .from(workflowStepsTable)
    .where(eq(workflowStepsTable.workflowId, params.workflowId))
    .orderBy(workflowStepsTable.order);

  const data = ListStepsResponse.parse(
    steps.map((s) => ({
      id: s.id,
      workflowId: s.workflowId,
      type: s.type,
      label: s.label,
      config: s.config,
      position: { x: s.positionX, y: s.positionY },
      order: s.order,
      parentStepId: s.parentStepId ?? null,
      createdAt: s.createdAt.toISOString(),
    }))
  );

  res.json(data);
});

router.post("/workflows/:workflowId/steps", async (req, res) => {
  const params = CreateStepParams.parse({ workflowId: Number(req.params.workflowId) });
  const body = CreateStepBody.parse(req.body);

  const [step] = await db
    .insert(workflowStepsTable)
    .values({
      workflowId: params.workflowId,
      type: body.type,
      label: body.label,
      config: body.config,
      positionX: Math.round(body.position.x),
      positionY: Math.round(body.position.y),
      order: body.order,
      parentStepId: body.parentStepId ?? null,
    })
    .returning();

  res.status(201).json({
    id: step.id,
    workflowId: step.workflowId,
    type: step.type,
    label: step.label,
    config: step.config,
    position: { x: step.positionX, y: step.positionY },
    order: step.order,
    parentStepId: step.parentStepId ?? null,
    createdAt: step.createdAt.toISOString(),
  });
});

router.put("/workflows/:workflowId/steps/:stepId", async (req, res) => {
  const params = UpdateStepParams.parse({
    workflowId: Number(req.params.workflowId),
    stepId: Number(req.params.stepId),
  });
  const body = UpdateStepBody.parse(req.body);

  const updates: Record<string, unknown> = {};
  if (body.type !== undefined) updates.type = body.type;
  if (body.label !== undefined) updates.label = body.label;
  if (body.config !== undefined) updates.config = body.config;
  if (body.position !== undefined) {
    updates.positionX = Math.round(body.position.x);
    updates.positionY = Math.round(body.position.y);
  }
  if (body.order !== undefined) updates.order = body.order;
  if (body.parentStepId !== undefined) updates.parentStepId = body.parentStepId;

  const [step] = await db
    .update(workflowStepsTable)
    .set(updates)
    .where(
      and(
        eq(workflowStepsTable.id, params.stepId),
        eq(workflowStepsTable.workflowId, params.workflowId)
      )
    )
    .returning();

  if (!step) {
    res.status(404).json({ message: "Step not found" });
    return;
  }

  const data = UpdateStepResponse.parse({
    id: step.id,
    workflowId: step.workflowId,
    type: step.type,
    label: step.label,
    config: step.config,
    position: { x: step.positionX, y: step.positionY },
    order: step.order,
    parentStepId: step.parentStepId ?? null,
    createdAt: step.createdAt.toISOString(),
  });

  res.json(data);
});

router.delete("/workflows/:workflowId/steps/:stepId", async (req, res) => {
  const params = DeleteStepParams.parse({
    workflowId: Number(req.params.workflowId),
    stepId: Number(req.params.stepId),
  });

  await db
    .delete(workflowStepsTable)
    .where(
      and(
        eq(workflowStepsTable.id, params.stepId),
        eq(workflowStepsTable.workflowId, params.workflowId)
      )
    );

  res.status(204).send();
});

export default router;
