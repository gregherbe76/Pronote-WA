import { Router, type IRouter } from "express";
import * as unipile from "../lib/unipile";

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
  const accountId = req.query.accountId as string;
  if (!accountId) {
    res.status(400).json({ message: "accountId query parameter is required" });
    return;
  }
  const limit = req.query.limit ? Number(req.query.limit) : 20;
  const chats = await unipile.listChats(accountId, limit);
  res.json(chats);
});

router.post("/messaging/send", async (req, res) => {
  if (!unipile.isConfigured()) {
    res.status(503).json({ message: "Unipile is not configured." });
    return;
  }
  const { accountId, chatId, text } = req.body as {
    accountId: string;
    chatId: string;
    text: string;
  };

  if (!accountId || !chatId || !text) {
    res.status(400).json({ message: "accountId, chatId, and text are required" });
    return;
  }

  const message = await unipile.sendMessage(accountId, chatId, text);
  res.status(201).json(message);
});

export default router;
