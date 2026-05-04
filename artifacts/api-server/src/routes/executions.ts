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
import * as unipile from "../lib/unipile";
import { logger } from "../lib/logger";

interface StepConfig {
  url?: string;
  selector?: string;
  value?: string;
  duration?: number;
  waitFor?: string;
  format?: string;
  variable?: string;
  platform?: string;
  recipient?: string;
  template?: string;
  accountId?: string;
  chatId?: string;
  description?: string;
  [key: string]: unknown;
}

async function executeStep(
  step: { type: string; label: string; config: unknown },
  context: Record<string, string>,
): Promise<{ output: Record<string, unknown> }> {
  const config = (step.config ?? {}) as StepConfig;

  function interpolate(text: string): string {
    return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => context[key] ?? `{{${key}}}`);
  }

  switch (step.type) {
    case "navigate":
      return { output: { message: `Navigate to ${config.url ?? "unknown URL"}`, url: config.url } };

    case "click":
      return { output: { message: `Click on ${config.selector ?? "element"}`, selector: config.selector } };

    case "type":
      return { output: { message: `Type into ${config.selector ?? "input"}`, selector: config.selector } };

    case "wait":
      return { output: { message: `Wait ${config.duration ?? 0}ms for ${config.waitFor ?? "page"}` } };

    case "extract":
      if (config.variable) {
        context[config.variable] = `[Extracted from ${config.selector}]`;
      }
      return { output: { message: `Extract data from ${config.selector}`, variable: config.variable } };

    case "screenshot":
      return { output: { message: "Screenshot captured" } };

    case "condition":
      return { output: { message: "Condition evaluated" } };

    case "loop":
      return { output: { message: "Loop executed" } };

    case "send_message": {
      if (config.platform === "whatsapp" && unipile.isConfigured()) {
        const defaults = unipile.getWhatsAppDefaults();
        const accountId = config.accountId || defaults.accountId;
        const chatId = config.chatId || defaults.chatId;
        const text = interpolate(config.template ?? "");

        if (!accountId || !chatId) {
          return {
            output: {
              message: "WhatsApp message prepared (no accountId/chatId configured)",
              text,
              provider: "unipile",
              status: "pending_config",
            },
          };
        }

        const result = await unipile.sendMessage(accountId, chatId, text);
        return {
          output: {
            message: "WhatsApp message sent via Unipile",
            messageId: result.id,
            provider: "unipile",
          },
        };
      }
      return {
        output: {
          message: `Message step: ${config.platform ?? "unknown"} (Unipile ${unipile.isConfigured() ? "configured" : "not configured"})`,
        },
      };
    }

    default:
      return { output: { message: `Step "${step.label}" (${step.type}) completed` } };
  }
}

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
  const context: Record<string, string> = {};

  for (const step of steps) {
    try {
      const result = await executeStep(step, context);
      const [log] = await db
        .insert(executionLogsTable)
        .values({
          executionId: execution.id,
          stepId: step.id,
          stepLabel: step.label,
          status: "success",
          output: result.output,
          completedAt: new Date(),
        })
        .returning();
      logs.push(log);
    } catch (err) {
      hasError = true;
      logger.error({ err, stepId: step.id, stepType: step.type }, "Step execution failed");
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
