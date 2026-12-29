import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  getStoredConnectionWithTokens,
  recordSocialAutomationEvent,
} from '@/lib/cmsStore';
import { decryptTokenPayload } from '@/lib/platformOAuth';
import { findUserById, updateUser } from '@/lib/saasStore';
import { generateCustomerReply } from '@/lib/aiEngine';

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (!appSecret) return true; // skip only when secret is not configured
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex')}`;
  const bufA = Buffer.from(signatureHeader);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Meta Webhook Verification Handshake (GET)
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN || 'deepsi_meta_verify_2026';

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

// Meta Webhook Event Receiver (POST): Messenger DMs & Page Comments
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid Meta signature' }, { status: 401 });
  }

  try {
    const payload = JSON.parse(rawBody);
    if (payload.object !== 'page' || !Array.isArray(payload.entry)) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    for (const entry of payload.entry) {
      const pageId = String(entry.id || '');
      if (!pageId) continue;

      const conn = await getStoredConnectionWithTokens({ providerAccountId: pageId });
      if (!conn || conn.status !== 'connected') continue;

      const tokens = decryptTokenPayload(conn.encryptedTokens);
      const pageAccessToken =
        typeof tokens?.pageAccessToken === 'string' ? tokens.pageAccessToken : '';
      if (!pageAccessToken) continue;

      const user = await findUserById(conn.userId);
      if (!user || user.status !== 'active') continue;

      // 1. Handle Messenger Incoming DMs
      if (Array.isArray(entry.messaging)) {
        for (const msgEvent of entry.messaging) {
          const senderId = msgEvent?.sender?.id ? String(msgEvent.sender.id) : '';
          const text = msgEvent?.message?.text ? String(msgEvent.message.text).trim() : '';
          const isEcho = Boolean(msgEvent?.message?.is_echo);

          if (!senderId || !text || isEcho || senderId === pageId) continue;

          const aiReply = await generateCustomerReply({
            user,
            incomingText: text,
            channelName: conn.accountLabel || 'Facebook Messenger',
            isComment: false,
          });

          const sendRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/messages?access_token=${encodeURIComponent(pageAccessToken)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: senderId },
                messaging_type: 'RESPONSE',
                message: { text: aiReply.text },
              }),
            }
          );

          const sendJson = await sendRes.json().catch(() => ({}));
          await recordSocialAutomationEvent({
            userId: user.id,
            connectionId: conn.id,
            platformName: conn.accountLabel,
            kind: 'messenger_reply',
            incomingText: text,
            outputText: aiReply.text,
            externalId: sendJson?.message_id ? String(sendJson.message_id) : undefined,
            provider: aiReply.provider,
            status: sendRes.ok ? 'success' : 'failed',
            errorMessage: sendRes.ok ? undefined : sendJson?.error?.message,
          });

          if (sendRes.ok) {
            await updateUser(user.id, (u) => ({
              ...u,
              tokensUsedThisMonth: u.tokensUsedThisMonth + aiReply.tokensEstimated,
            }));
          }
        }
      }

      // 2. Handle Public Page Comments (Feed Changes)
      if (Array.isArray(entry.changes)) {
        for (const change of entry.changes) {
          if (change.field !== 'feed') continue;
          const val = change.value || {};
          if (val.item !== 'comment' || val.verb !== 'add') continue;
          const commentId = val.comment_id ? String(val.comment_id) : '';
          const fromId = val.from?.id ? String(val.from.id) : '';
          const message = typeof val.message === 'string' ? val.message.trim() : '';

          if (!commentId || !message || fromId === pageId) continue;

          const aiReply = await generateCustomerReply({
            user,
            incomingText: message,
            channelName: conn.accountLabel || 'Facebook Fanpage',
            isComment: true,
          });

          const commentRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/comments`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                message: aiReply.text,
                access_token: pageAccessToken,
              }),
            }
          );

          const commentJson = await commentRes.json().catch(() => ({}));
          await recordSocialAutomationEvent({
            userId: user.id,
            connectionId: conn.id,
            platformName: conn.accountLabel,
            kind: 'comment_reply',
            incomingText: message,
            outputText: aiReply.text,
            externalId: commentJson?.id ? String(commentJson.id) : undefined,
            provider: aiReply.provider,
            status: commentRes.ok ? 'success' : 'failed',
            errorMessage: commentRes.ok ? undefined : commentJson?.error?.message,
          });

          if (commentRes.ok) {
            await updateUser(user.id, (u) => ({
              ...u,
              tokensUsedThisMonth: u.tokensUsedThisMonth + aiReply.tokensEstimated,
            }));
          }
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 400 });
  }
}
