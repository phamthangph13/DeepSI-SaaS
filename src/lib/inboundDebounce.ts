import crypto from 'node:crypto';
import { getDb } from '@/lib/mongodb';
import type { NormalizedAttachment } from '@/lib/mediaIngestion';

export type ReplyPacingMode = 'instant' | 'natural' | 'patient';

export interface InboundBucketItem {
  msgId: string;
  text: string;
  attachments: NormalizedAttachment[];
  providerTs: number;
  receivedAt: number;
}

export interface InboundTurnBucketDoc {
  key: string;
  userId: string;
  connectionId: string;
  channelFamily: string;
  senderId: string;
  customerName?: string;
  items: InboundBucketItem[];
  version: number;
  firstMsgAt: number;
  lastMsgAt: number;
  flushAfter: number;
  maxFlushAt: number;
  lockOwner?: string;
  lockExpiresAt?: number;
  status: 'buffering' | 'processing' | 'done';
  expiresAt: Date;
}

export interface ClaimedTurnSnapshot {
  key: string;
  version: number;
  combinedText: string;
  rawTexts: string[];
  attachments: NormalizedAttachment[];
  customerName?: string;
  itemCount: number;
  spanMs: number;
}

const BUCKET_TTL_MS = 60 * 60 * 1000; // 1h TTL auto-cleanup
const LEASE_MS = 45_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPacingConfig(mode: ReplyPacingMode = 'natural') {
  if (mode === 'instant') {
    return { base: 900, greeting: 1_200, trailing: 1_500, mediaOnly: 2_000, burst: 1_000, maxWait: 4_000 };
  }
  if (mode === 'patient') {
    return { base: 3_500, greeting: 4_500, trailing: 6_000, mediaOnly: 7_500, burst: 4_000, maxWait: 18_000 };
  }
  return { base: 2_200, greeting: 3_500, trailing: 4_500, mediaOnly: 5_500, burst: 3_000, maxWait: 12_000 };
}

/**
 * Adaptive quiet window based on what the customer just sent.
 * Waits longer for media-only uploads, greetings ("shop ơi"), and trailing unfinished sentences.
 */
export function computeAdaptiveDelayMs(input: {
  text: string;
  hasAttachments: boolean;
  itemCount: number;
  mode?: ReplyPacingMode;
}): number {
  const cfg = getPacingConfig(input.mode);
  const t = (input.text || '').trim();

  if (input.hasAttachments && !t) return cfg.mediaOnly;

  const lower = t.toLowerCase();
  if (/^(hi+|hello+|hey+|chào|xin chào|alo+|shop ơi|ad ơi|bro ơi)[!?. ]*$/i.test(lower)) {
    return cfg.greeting;
  }
  if (
    t.endsWith('...') ||
    t.endsWith('…') ||
    /(là|còn|với|thì|cho em|cho mình|sđt|địa chỉ|số điện thoại|và|hoặc|mà)$/i.test(lower)
  ) {
    return cfg.trailing;
  }
  if (input.itemCount >= 3) return cfg.burst;
  if (t.length <= 16 && /^[okdạvâng👍❤️👌\s.,!]+$/i.test(lower)) return 1_200;
  return cfg.base;
}

export function buildBucketKey(userId: string, connectionId: string, senderId: string): string {
  return `${userId}::${connectionId}::${senderId}`;
}

/**
 * Enqueues an incoming DM into MongoDB atomic debounce bucket.
 * Returns `{ shouldOwnFlush, ownerId }`. Only ONE serverless Lambda waits & flushes the entire burst!
 */
export async function enqueueInboundTurn(input: {
  userId: string;
  connectionId: string;
  channelFamily: string;
  senderId: string;
  customerName?: string;
  msgId: string;
  text: string;
  attachments?: NormalizedAttachment[];
  providerTs?: number;
  pacingMode?: ReplyPacingMode;
}): Promise<{ key: string; shouldOwnFlush: boolean; ownerId: string; version: number }> {
  const db = await getDb();
  const col = db.collection<InboundTurnBucketDoc>('inbound_turn_buckets');
  const key = buildBucketKey(input.userId, input.connectionId, input.senderId);
  const now = Date.now();
  const ownerId = `lmb_${crypto.randomBytes(5).toString('hex')}`;
  const atts = input.attachments || [];
  const cfg = getPacingConfig(input.pacingMode);

  const existing = await col.findOne({ key });
  const isStaleOrDone =
    !existing ||
    existing.status === 'done' ||
    (existing.lockExpiresAt && existing.lockExpiresAt < now);

  const item: InboundBucketItem = {
    msgId: input.msgId || `m-${now}-${crypto.randomBytes(3).toString('hex')}`,
    text: input.text || '',
    attachments: atts,
    providerTs: input.providerTs && input.providerTs > 0 ? input.providerTs : now,
    receivedAt: now,
  };

  if (isStaleOrDone) {
    const delayMs = computeAdaptiveDelayMs({
      text: item.text,
      hasAttachments: atts.length > 0,
      itemCount: 1,
      mode: input.pacingMode,
    });
    const maxFlushAt = now + cfg.maxWait;
    const flushAfter = Math.min(maxFlushAt, now + delayMs);
    await col.updateOne(
      { key },
      {
        $set: {
          userId: input.userId,
          connectionId: input.connectionId,
          channelFamily: input.channelFamily,
          senderId: input.senderId,
          customerName: input.customerName,
          items: [item],
          version: 1,
          firstMsgAt: now,
          lastMsgAt: now,
          flushAfter,
          maxFlushAt,
          lockOwner: ownerId,
          lockExpiresAt: now + LEASE_MS,
          status: 'buffering',
          expiresAt: new Date(now + BUCKET_TTL_MS),
        },
      },
      { upsert: true }
    );
    return { key, shouldOwnFlush: true, ownerId, version: 1 };
  }

  // Bucket already active — append item, bump version, extend flushAfter up to maxFlushAt
  const nextCount = (existing.items?.length || 0) + 1;
  const delayMs = computeAdaptiveDelayMs({
    text: item.text,
    hasAttachments: atts.length > 0,
    itemCount: nextCount,
    mode: input.pacingMode,
  });
  const nextFlushAfter = Math.min(existing.maxFlushAt || now + cfg.maxWait, now + delayMs);

  const updated = await col.findOneAndUpdate(
    { key },
    {
      $push: { items: { $each: [item], $slice: -20 } },
      $inc: { version: 1 },
      $set: {
        lastMsgAt: now,
        flushAfter: nextFlushAfter,
        ...(input.customerName ? { customerName: input.customerName } : {}),
        expiresAt: new Date(now + BUCKET_TTL_MS),
      },
    },
    { returnDocument: 'after' }
  );

  // If the current owner already finished processing or lost its lease, take over
  if (!existing.lockOwner || (existing.lockExpiresAt && existing.lockExpiresAt < now)) {
    const claimed = await col.findOneAndUpdate(
      { key, $or: [{ lockOwner: { $exists: false } }, { lockExpiresAt: { $lt: now } }] },
      { $set: { lockOwner: ownerId, lockExpiresAt: now + LEASE_MS, status: 'buffering' } },
      { returnDocument: 'after' }
    );
    return {
      key,
      shouldOwnFlush: Boolean(claimed && claimed.lockOwner === ownerId),
      ownerId,
      version: updated?.version || 1,
    };
  }

  return {
    key,
    shouldOwnFlush: false,
    ownerId,
    version: updated?.version || existing.version + 1,
  };
}

/**
 * Waits until the adaptive quiet window settles (or maxFlushAt is reached),
 * sorts all coalesced items by providerTs (fixes out-of-order webhooks!),
 * and atomically claims a snapshot at `version`.
 */
export async function waitAndClaimFlush(input: {
  key: string;
  ownerId: string;
}): Promise<ClaimedTurnSnapshot | null> {
  const db = await getDb();
  const col = db.collection<InboundTurnBucketDoc>('inbound_turn_buckets');

  for (let loop = 0; loop < 12; loop++) {
    const doc = await col.findOne({ key: input.key });
    if (!doc || doc.status === 'done' || doc.lockOwner !== input.ownerId) {
      return null;
    }

    const now = Date.now();
    const targetMs = Math.min(doc.flushAfter, doc.maxFlushAt);
    const waitMs = targetMs - now;
    if (waitMs > 120) {
      await sleep(Math.min(waitMs, 3_500));
      continue;
    }

    // Quiet window settled — claim exact version atomically
    const claimed = await col.findOneAndUpdate(
      {
        key: input.key,
        lockOwner: input.ownerId,
        version: doc.version,
      },
      {
        $set: {
          status: 'processing',
          lockExpiresAt: Date.now() + LEASE_MS,
        },
      },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      // Version bumped right before claim — loop once more to gather the new message!
      continue;
    }

    const sorted = [...(claimed.items || [])].sort(
      (a, b) => (a.providerTs || a.receivedAt) - (b.providerTs || b.receivedAt)
    );
    const rawTexts = sorted.map((i) => i.text.trim()).filter(Boolean);
    const attachments = sorted.flatMap((i) => i.attachments || []).slice(0, 4);
    const spanMs =
      sorted.length > 1
        ? Math.max(0, sorted[sorted.length - 1].receivedAt - sorted[0].receivedAt)
        : 0;

    let combinedText = '';
    if (rawTexts.length <= 1) {
      combinedText = rawTexts[0] || '';
    } else {
      const sec = (spanMs / 1000).toFixed(1);
      combinedText =
        `[Khách gửi liên tiếp ${sorted.length} tin trong ${sec} giây:]\n` +
        sorted
          .map((it, idx) => {
            const label =
              it.text.trim() ||
              (it.attachments?.length
                ? `[Gửi ${it.attachments.map((a) => a.name || a.kind).join(', ')}]`
                : '');
            return `${idx + 1}. ${label}`;
          })
          .filter(Boolean)
          .join('\n');
    }

    return {
      key: claimed.key,
      version: claimed.version,
      combinedText,
      rawTexts,
      attachments,
      customerName: claimed.customerName,
      itemCount: sorted.length,
      spanMs,
    };
  }

  return null;
}

/**
 * Barge-in Check: verifies no new customer message arrived while the AI was thinking.
 * Returns `true` if a barge-in occurred (caller should abort sending the stale reply!).
 */
export async function checkBargeInBeforeSend(key: string, processedVersion: number): Promise<boolean> {
  const db = await getDb();
  const doc = await db.collection<InboundTurnBucketDoc>('inbound_turn_buckets').findOne(
    { key },
    { projection: { version: 1, status: 1 } }
  );
  if (!doc || doc.status === 'done') return false;
  return doc.version > processedVersion;
}

export async function completeTurnBucket(key: string, ownerId: string): Promise<void> {
  const db = await getDb();
  await db.collection<InboundTurnBucketDoc>('inbound_turn_buckets').updateOne(
    { key, lockOwner: ownerId },
    {
      $set: {
        status: 'done',
        items: [],
        lockExpiresAt: 0,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    }
  );
}

/**
 * Splits a long multi-paragraph reply into at most 2 natural chat bubbles for Messenger/IG/Zalo.
 * Never splits numbered price lists or short messages so info stays easy to scan.
 */
export function splitReplyIntoBubbles(replyText: string, maxBubbles = 2): string[] {
  const t = (replyText || '').trim();
  if (!t || maxBubbles <= 1 || t.length <= 320) return [t].filter(Boolean);
  // Don't split structured lists/tables
  if (/^\s*[-*•\d]+[.)]/m.test(t)) return [t];

  const paragraphs = t
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length < 2) return [t];

  const first = paragraphs[0];
  const rest = paragraphs.slice(1).join('\n\n');
  if (first.length < 30 || rest.length < 30) return [t];
  return [first, rest].slice(0, maxBubbles);
}
