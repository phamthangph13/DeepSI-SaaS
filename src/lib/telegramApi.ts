import { getDb } from '@/lib/mongodb';

export interface TelegramInlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramStoredAttachment {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'pdf' | 'file';
  fileId: string;
  name: string;
  mimeType?: string;
  size?: number;
}

export interface TelegramStoredMessage {
  id: string;
  userId: string;
  connectionId: string;
  chatId: string;
  chatTitle: string;
  chatType: 'private' | 'group' | 'supergroup' | 'channel';
  fromId: string;
  fromName: string;
  isBot: boolean;
  text: string;
  attachments: TelegramStoredAttachment[];
  createdAt: string;
}

const TG_BASE = 'https://api.telegram.org';

export async function callTelegramApi<T = unknown>(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const res = await fetch(`${TG_BASE}/bot${encodeURIComponent(botToken)}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify(payload ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  return {
    ok: Boolean(res.ok && json?.ok),
    result: json?.result as T | undefined,
    description: typeof json?.description === 'string' ? json.description : undefined,
  };
}

export async function getTelegramMe(botToken: string) {
  return callTelegramApi<{
    id: number;
    is_bot: boolean;
    first_name: string;
    username: string;
  }>(botToken, 'getMe');
}

export async function setTelegramWebhook(input: {
  botToken: string;
  webhookUrl: string;
  secretToken: string;
}) {
  return callTelegramApi<boolean>(input.botToken, 'setWebhook', {
    url: input.webhookUrl,
    secret_token: input.secretToken,
    allowed_updates: ['message', 'edited_message', 'channel_post', 'callback_query'],
    drop_pending_updates: false,
  });
}

export async function sendTelegramMessage(input: {
  botToken: string;
  chatId: string | number;
  text: string;
  parseMode?: 'HTML' | 'Markdown';
  inlineKeyboard?: TelegramInlineButton[][];
}) {
  return callTelegramApi<{ message_id: number }>(input.botToken, 'sendMessage', {
    chat_id: input.chatId,
    text: input.text,
    ...(input.parseMode ? { parse_mode: input.parseMode } : {}),
    ...(input.inlineKeyboard
      ? { reply_markup: { inline_keyboard: input.inlineKeyboard } }
      : {}),
  });
}

export async function sendTelegramChatAction(
  botToken: string,
  chatId: string | number,
  action: 'typing' | 'upload_photo' | 'upload_document' = 'typing'
) {
  return callTelegramApi<boolean>(botToken, 'sendChatAction', {
    chat_id: chatId,
    action,
  }).catch(() => ({ ok: false }));
}

export async function answerTelegramCallbackQuery(input: {
  botToken: string;
  callbackQueryId: string;
  text?: string;
}) {
  return callTelegramApi<boolean>(input.botToken, 'answerCallbackQuery', {
    callback_query_id: input.callbackQueryId,
    ...(input.text ? { text: input.text } : {}),
  });
}

export async function fetchTelegramFileBinary(botToken: string, fileId: string): Promise<{
  ok: boolean;
  buffer?: ArrayBuffer;
  filePath?: string;
}> {
  const info = await callTelegramApi<{ file_path?: string }>(botToken, 'getFile', {
    file_id: fileId,
  });
  if (!info.ok || !info.result?.file_path) return { ok: false };
  const fileRes = await fetch(
    `${TG_BASE}/file/bot${encodeURIComponent(botToken)}/${info.result.file_path}`,
    { signal: AbortSignal.timeout(8_000) }
  );
  if (!fileRes.ok) return { ok: false };
  const buffer = await fileRes.arrayBuffer();
  return { ok: true, buffer, filePath: info.result.file_path };
}

export async function storeTelegramMessage(msg: TelegramStoredMessage): Promise<void> {
  const db = await getDb();
  await db.collection<TelegramStoredMessage>('telegram_messages').insertOne(msg);
}

export async function listTelegramMessages(input: {
  userId: string;
  connectionId: string;
  limit?: number;
}): Promise<TelegramStoredMessage[]> {
  const db = await getDb();
  const docs = await db
    .collection<TelegramStoredMessage>('telegram_messages')
    .find({ userId: input.userId, connectionId: input.connectionId })
    .sort({ createdAt: -1 })
    .limit(input.limit ?? 120)
    .toArray();
  return docs.map((d) => {
    const { _id: _omit, ...rest } = d as TelegramStoredMessage & { _id?: unknown };
    void _omit;
    return rest;
  });
}
