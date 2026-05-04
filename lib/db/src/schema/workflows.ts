import { pgTable, serial, text, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const workflowsTable = pgTable("workflows", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  status: text("status", { enum: ["active", "paused", "draft"] }).notNull().default("draft"),
  executionMode: text("execution_mode", { enum: ["server", "client", "both"] }).notNull().default("server"),
  schedule: text("schedule"),
  lastRunAt: timestamp("last_run_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertWorkflowSchema = createInsertSchema(workflowsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertWorkflow = z.infer<typeof insertWorkflowSchema>;
export type Workflow = typeof workflowsTable.$inferSelect;

export const workflowStepsTable = pgTable("workflow_steps", {
  id: serial("id").primaryKey(),
  workflowId: integer("workflow_id").notNull().references(() => workflowsTable.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["navigate", "click", "type", "extract", "wait", "screenshot", "condition", "loop", "send_message", "ai_analyze"] }).notNull(),
  label: text("label").notNull(),
  config: jsonb("config").notNull().default({}),
  positionX: integer("position_x").notNull().default(0),
  positionY: integer("position_y").notNull().default(0),
  order: integer("order").notNull().default(0),
  parentStepId: integer("parent_step_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertStepSchema = createInsertSchema(workflowStepsTable).omit({ id: true, createdAt: true });
export type InsertStep = z.infer<typeof insertStepSchema>;
export type WorkflowStep = typeof workflowStepsTable.$inferSelect;

export const executionsTable = pgTable("executions", {
  id: serial("id").primaryKey(),
  workflowId: integer("workflow_id").notNull().references(() => workflowsTable.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "running", "success", "failed"] }).notNull().default("pending"),
  mode: text("mode", { enum: ["server", "client"] }).notNull().default("server"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  duration: integer("duration"),
  error: text("error"),
});

export const insertExecutionSchema = createInsertSchema(executionsTable).omit({ id: true, startedAt: true });
export type InsertExecution = z.infer<typeof insertExecutionSchema>;
export type Execution = typeof executionsTable.$inferSelect;

export const executionLogsTable = pgTable("execution_logs", {
  id: serial("id").primaryKey(),
  executionId: integer("execution_id").notNull().references(() => executionsTable.id, { onDelete: "cascade" }),
  stepId: integer("step_id").notNull(),
  stepLabel: text("step_label").notNull(),
  status: text("status", { enum: ["pending", "running", "success", "failed", "skipped"] }).notNull().default("pending"),
  output: jsonb("output"),
  error: text("error"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const insertExecutionLogSchema = createInsertSchema(executionLogsTable).omit({ id: true, startedAt: true });
export type InsertExecutionLog = z.infer<typeof insertExecutionLogSchema>;
export type ExecutionLog = typeof executionLogsTable.$inferSelect;
