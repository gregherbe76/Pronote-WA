import { Router, type IRouter } from "express";
import { z } from "zod";
import * as unipile from "../lib/unipile";

const ListChatsQuery = z.object({
  accountId: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const SendMessageBody = z.object({
  accountId: z.string().min(1),
  chatId: z.string().min(1),
  text: z.string().min(1).max(10000),
});

const router: IRouter = Router();

router.get("/messaging/status", async (_req, res) => {
  res.json({
    configured: unipile.isConfigured(),
    provider: "unipile",
  });
});

router.get("/messaging/accounts", async (_req, res) => {
  if (!unipile.isConfigured()) {
    res.status(503).json({ message: "Unipile is not configured. Set UNIPILE_API_KEY and UNIPILE_DSN." });
    return;
  }
  const accounts = await unipile.listAccounts();
  res.json(accounts);
});

router.get("/messaging/chats", async (req, res) => {
  if (!unipile.isConfigured()) {
    res.status(503).json({ message: "Unipile is not configured." });
    return;
  }
  const query = ListChatsQuery.parse(req.query);
  const chats = await unipile.listChats(query.accountId, query.limit);
  res.json(chats);
});

router.post("/messaging/send", async (req, res) => {
  if (!unipile.isConfigured()) {
    res.status(503).json({ message: "Unipile is not configured." });
    return;
  }
  const body = SendMessageBody.parse(req.body);
  const message = await unipile.sendMessage(body.accountId, body.chatId, body.text);
  res.status(201).json(message);
});

export default router;
