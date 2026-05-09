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
import * as ai from "../lib/anthropic";
import { logger } from "../lib/logger";
import {
  createPage,
  executeNavigate,
  executeType,
  executeClick,
  executeWait,
  waitForNavigation,
  executeExtract,
  executeScreenshot,
} from "../lib/browser";
import type { Page } from "puppeteer-core";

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

function interpolate(text: string, context: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (context[key] !== undefined) return context[key];
    if (process.env[key] !== undefined) return process.env[key]!;
    return `{{${key}}}`;
  });
}

async function executeStep(
  step: { type: string; label: string; config: unknown },
  context: Record<string, string>,
  page: Page | null,
): Promise<{ output: Record<string, unknown> }> {
  const config = (step.config ?? {}) as StepConfig;

  switch (step.type) {
    case "navigate": {
      if (!page) throw new Error("No browser page available");
      const navConfig = { ...config, url: config.url ? interpolate(config.url, context) : config.url };
      const output = await executeNavigate(page, navConfig);
      return { output };
    }

    case "click": {
      if (!page) throw new Error("No browser page available");
      const output = await executeClick(page, config);
      return { output };
    }

    case "type": {
      if (!page) throw new Error("No browser page available");
      const typeConfig = { ...config, value: config.value ? interpolate(config.value, context) : config.value };
      const output = await executeType(page, typeConfig, context);
      return { output };
    }

    case "wait": {
      if (!page) throw new Error("No browser page available");
      if (config.waitForUrl) {
        const output = await waitForNavigation(page, config.waitForUrl as string, (config.duration ?? 30000));
        return { output };
      }
      const output = await executeWait(page, config);
      return { output };
    }

    case "extract": {
      if (!page) throw new Error("No browser page available");
      const output = await executeExtract(page, config, context);
      return { output };
    }

    case "screenshot": {
      if (!page) throw new Error("No browser page available");
      const output = await executeScreenshot(page);
      return { output };
    }

    case "ai_analyze": {
      if (!ai.isConfigured()) {
        return { output: { message: "AI not configured (Anthropic integration missing)" } };
      }
      const now = new Date();
      const dateStr = now.toLocaleDateString("fr-FR", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "Europe/Luxembourg" });
      const timeStr = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Luxembourg" });
      const tomorrowDate = new Date(now.getTime() + 86400000);
      const tomorrowStr = tomorrowDate.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Luxembourg" });
      const dateContext = `Nous sommes le ${dateStr}, il est ${timeStr}. Demain c'est ${tomorrowStr}. Concentre-toi sur les devoirs à faire pour DEMAIN et les jours suivants, pas ceux qui étaient pour aujourd'hui (déjà passés).`;
      const rawPrompt = interpolate(typeof config.prompt === "string" ? config.prompt : "", context);
      const prompt = `${dateContext}\n\n${rawPrompt}`;
      const inputVarRaw = typeof config.inputVariable === "string" ? config.inputVariable : "pronote_content";
      const outputVar = typeof config.variable === "string" ? config.variable : "ai_analysis";
      const allowEmpty = inputVarRaw.trim() === "";
      const inputVars = inputVarRaw.split(",").map((v: string) => v.trim()).filter(Boolean);
      const inputParts = inputVars.map((v: string) => context[v] ?? "").filter(Boolean);
      if (!allowEmpty && !inputParts.length) {
        return { output: { message: `No data in variable(s) "${inputVarRaw}"`, variable: outputVar } };
      }
      const inputData = inputParts.length ? inputParts.join("\n\n---\n\n") : "(aucune donnée — génère le message à partir du prompt seul)";
      const result = await ai.analyzeWithClaude(prompt, inputData);
      context[outputVar] = result;
      return {
        output: {
          message: `AI analysis complete (${result.length} chars)`,
          variable: outputVar,
          preview: result,
        },
      };
    }

    case "condition":
      return { output: { message: "Condition evaluated" } };

    case "loop":
      return { output: { message: "Loop executed" } };

    case "send_message": {
      if (config.platform === "whatsapp" && unipile.isConfigured()) {
        const defaults = unipile.getWhatsAppDefaults();
        const accountId = config.accountId || defaults.accountId;
        const text = interpolate(config.template ?? "", context);

        if (text.trim().toUpperCase() === "RAS") {
          return {
            output: {
              message: "Skipped: RAS (rien à signaler)",
              provider: "unipile",
              status: "skipped",
            },
          };
        }

        const phoneNumber = config.phoneNumber ? interpolate(config.phoneNumber as string, context) : undefined;

        if (phoneNumber) {
          const result = await unipile.sendNewChat(accountId, phoneNumber, text);
          return {
            output: {
              message: `WhatsApp sent to ${phoneNumber} via Unipile`,
              chatId: result.chat_id,
              provider: "unipile",
            },
          };
        }

        const chatId = config.chatId || defaults.chatId;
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

export async function runWorkflow(workflowId: number) {
  const [workflow] = await db
    .select()
    .from(workflowsTable)
    .where(eq(workflowsTable.id, workflowId));

  if (!workflow) {
    throw new Error(`Workflow ${workflowId} not found`);
  }

  const steps = await db
    .select()
    .from(workflowStepsTable)
    .where(eq(workflowStepsTable.workflowId, workflowId))
    .orderBy(workflowStepsTable.order);

  const startTime = new Date();

  const [execution] = await db
    .insert(executionsTable)
    .values({
      workflowId,
      status: "running",
      mode: workflow.executionMode === "both" ? "server" : (workflow.executionMode as "server" | "client"),
    })
    .returning();

  const logs = [];
  let hasError = false;
  const context: Record<string, string> = {};

  const hasBrowserSteps = steps.some((s) =>
    ["navigate", "click", "type", "wait", "extract", "screenshot"].includes(s.type),
  );

  let page: Page | null = null;
  try {
    if (hasBrowserSteps) {
      page = await createPage();
      logger.info({ workflowId, executionId: execution.id }, "Browser page created for execution");
    }

    for (const step of steps) {
      try {
        const result = await executeStep(step, context, page);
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
  } finally {
    if (page) {
      try {
        const ctx = page.browserContext();
        await page.close();
        await ctx.close();
      } catch {
        logger.warn("Failed to close browser page/context");
      }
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
    .where(eq(workflowsTable.id, workflowId));

  return {
    id: updatedExecution.id,
    workflowId: updatedExecution.workflowId,
    workflowName: workflow.name,
    status: updatedExecution.status,
    mode: updatedExecution.mode,
    startedAt: updatedExecution.startedAt.toISOString(),
    completedAt: updatedExecution.completedAt?.toISOString() ?? null,
    duration: updatedExecution.duration ?? null,
    error: updatedExecution.error ?? null,
  };
}

router.post("/workflows/:workflowId/execute", async (req, res) => {
  const params = ExecuteWorkflowParams.parse({ workflowId: Number(req.params.workflowId) });
  const result = await runWorkflow(params.workflowId);
  res.status(201).json(result);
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
