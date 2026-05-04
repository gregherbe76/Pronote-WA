import { logger } from "./logger";

const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY ?? "";
const UNIPILE_DSN = process.env.UNIPILE_DSN ?? "";
const UNIPILE_WHATSAPP_ACCOUNT_ID = process.env.UNIPILE_WHATSAPP_ACCOUNT_ID ?? "";
const UNIPILE_WHATSAPP_CHAT_ID = process.env.UNIPILE_WHATSAPP_CHAT_ID ?? "";

function getBaseUrl(): string {
  if (!UNIPILE_DSN) throw new Error("UNIPILE_DSN is not configured");
  let dsn = UNIPILE_DSN.trim().replace(/\/+$/, "");
  if (!dsn.startsWith("http://") && !dsn.startsWith("https://")) {
    dsn = `https://${dsn}`;
  }
  return dsn;
}

function getHeaders(): Record<string, string> {
  if (!UNIPILE_API_KEY) throw new Error("UNIPILE_API_KEY is not configured");
  return {
    "X-API-KEY": UNIPILE_API_KEY,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

async function unipileRequest<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const url = `${getBaseUrl()}${path}`;
  const options: RequestInit = {
    method,
    headers: getHeaders(),
  };
  if (body) {
    options.body = JSON.stringify(body);
  }

  logger.info({ method, path }, "Unipile API request");

  const response = await fetch(url, options);

  if (!response.ok) {
    const errorText = await response.text();
    logger.error(
      { status: response.status, path, error: errorText },
      "Unipile API error",
    );
    throw new Error(
      `Unipile API error ${response.status}: ${errorText}`,
    );
  }

  return response.json() as Promise<T>;
}

export interface UnipileAccount {
  id: string;
  name: string;
  type: string;
  status: string;
  created_at?: string;
}

export interface UnipileChat {
  id: string;
  account_id: string;
  name?: string;
  attendees?: Array<{ id: string; display_name?: string }>;
  timestamp?: string;
}

export interface UnipileMessage {
  id: string;
  chat_id: string;
  text: string;
  sender_id?: string;
  timestamp?: string;
}

export async function listAccounts(): Promise<UnipileAccount[]> {
  const data = await unipileRequest<{ items: UnipileAccount[] }>(
    "GET",
    "/api/v1/accounts",
  );
  return data.items ?? [];
}

export async function listChats(
  accountId: string,
  limit = 20,
): Promise<UnipileChat[]> {
  const data = await unipileRequest<{ items: UnipileChat[] }>(
    "GET",
    `/api/v1/chats?account_id=${encodeURIComponent(accountId)}&limit=${limit}`,
  );
  return data.items ?? [];
}

export async function sendMessage(
  accountId: string,
  chatId: string,
  text: string,
): Promise<UnipileMessage> {
  const data = await unipileRequest<UnipileMessage>(
    "POST",
    `/api/v1/chats/${encodeURIComponent(chatId)}/messages`,
    {
      account_id: accountId,
      text,
    },
  );
  return data;
}

export async function sendNewChat(
  accountId: string,
  attendeeId: string,
  text: string,
): Promise<{ chat_id: string; message_id: string }> {
  const data = await unipileRequest<{ chat_id: string; message_id: string }>(
    "POST",
    "/api/v1/chats",
    {
      account_id: accountId,
      attendees_ids: [attendeeId],
      text,
    },
  );
  return data;
}

export function isConfigured(): boolean {
  return Boolean(UNIPILE_API_KEY && UNIPILE_DSN);
}

export function getWhatsAppDefaults(): { accountId: string; chatId: string } {
  return {
    accountId: UNIPILE_WHATSAPP_ACCOUNT_ID,
    chatId: UNIPILE_WHATSAPP_CHAT_ID,
  };
}
