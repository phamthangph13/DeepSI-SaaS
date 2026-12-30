import {
  callDeepSIM1,
  extractTextViaDeepSIOcr,
  type DeepSIMessagePart,
} from '@/lib/aiEngine';
import { estimateVietnameseTokens, redactSensitiveSecrets } from '@/lib/conversationMemory';

export type AttachmentKind = 'image' | 'audio' | 'video' | 'pdf' | 'file';

export interface NormalizedAttachment {
  kind: AttachmentKind;
  name?: string;
  mimeType?: string;
  url?: string;
  dataUrl?: string;
  base64?: string;
  sizeBytes?: number;
  authHeader?: string;
  sourcePlatform?: string;
}

export interface IngestedMediaResult {
  /** Compact Vietnamese text summary persisted in encrypted conversation memory */
  summaryText: string;
  /** Multimodal parts attached ONLY to the current active turn sent to DeepSI-M1 */
  activeTurnParts: DeepSIMessagePart[];
  /** Number of attachments processed */
  mediaCount: number;
  /** Estimated token footprint for Token-Budget tracking */
  mediaTokensEstimate: number;
  /** True if OCR/text hinted potential sensitive card/CCCD/OTP content */
  sensitiveWarning: boolean;
}

const ALLOWED_HOST_SUFFIXES = [
  'fbcdn.net',
  'fbsbx.com',
  'cdninstagram.com',
  'instagram.com',
  'facebook.com',
  'api.telegram.org',
  'zdn.vn',
  'zadn.vn',
  'zaloapp.com',
  'zalo.me',
  'googleapis.com',
  'googleusercontent.com',
  'tiktokcdn.com',
  'tiktokv.com',
  'ibyteimg.com',
  'shopee.vn',
  'shopeemobile.com',
];

const MAX_BYTES: Record<AttachmentKind, number> = {
  image: 8 * 1024 * 1024,
  audio: 10 * 1024 * 1024,
  pdf: 12 * 1024 * 1024,
  file: 8 * 1024 * 1024,
  video: 20 * 1024 * 1024,
};

function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block localhost / IP literals
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return ALLOWED_HOST_SUFFIXES.some((suf) => host === suf || host.endsWith(`.${suf}`));
  } catch {
    return false;
  }
}

export function inferAttachmentKind(mimeType?: string, fileName?: string): AttachmentKind {
  const mime = (mimeType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/.test(name)) return 'image';
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|oga|m4a|aac)$/.test(name)) return 'audio';
  if (mime.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/.test(name)) return 'video';
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  return 'file';
}

function inferAudioFormat(mimeType?: string, fileName?: string): 'wav' | 'mp3' | 'ogg' | 'm4a' {
  const s = `${mimeType || ''} ${fileName || ''}`.toLowerCase();
  if (s.includes('wav')) return 'wav';
  if (s.includes('mp3') || s.includes('mpeg')) return 'mp3';
  if (s.includes('m4a') || s.includes('mp4')) return 'm4a';
  return 'ogg';
}

async function safeDownloadBinary(att: NormalizedAttachment): Promise<{
  ok: boolean;
  buffer?: Buffer;
  mimeType: string;
}> {
  const fallbackMime = att.mimeType || 'application/octet-stream';
  if (att.dataUrl && att.dataUrl.startsWith('data:')) {
    const m = att.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return { ok: false, mimeType: fallbackMime };
    const buf = Buffer.from(m[2], 'base64');
    if (buf.byteLength > MAX_BYTES[att.kind]) return { ok: false, mimeType: m[1] };
    return { ok: true, buffer: buf, mimeType: m[1] || fallbackMime };
  }
  if (att.base64) {
    const buf = Buffer.from(att.base64, 'base64');
    if (buf.byteLength > MAX_BYTES[att.kind]) return { ok: false, mimeType: fallbackMime };
    return { ok: true, buffer: buf, mimeType: fallbackMime };
  }
  if (!att.url || !isAllowedMediaUrl(att.url)) {
    return { ok: false, mimeType: fallbackMime };
  }

  try {
    const res = await fetch(att.url, {
      method: 'GET',
      headers: att.authHeader ? { Authorization: att.authHeader } : undefined,
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return { ok: false, mimeType: fallbackMime };
    const declaredLen = Number(res.headers.get('content-length') || 0);
    if (declaredLen > MAX_BYTES[att.kind]) return { ok: false, mimeType: fallbackMime };
    const ab = await res.arrayBuffer();
    if (ab.byteLength > MAX_BYTES[att.kind]) return { ok: false, mimeType: fallbackMime };
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim() || fallbackMime;
    return { ok: true, buffer: Buffer.from(ab), mimeType: contentType };
  } catch {
    return { ok: false, mimeType: fallbackMime };
  }
}

function extractReadableTextFromBuffer(buf: Buffer, mimeType: string, name?: string): string {
  const lower = `${mimeType} ${name || ''}`.toLowerCase();
  if (
    lower.startsWith('text/') ||
    lower.includes('json') ||
    lower.includes('csv') ||
    lower.includes('xml') ||
    /\.(txt|md|csv|json|log)$/.test(lower)
  ) {
    return buf.toString('utf8').slice(0, 12_000).trim();
  }
  if (lower.includes('pdf')) {
    // Lightweight zero-dependency PDF text extraction for uncompressed text streams
    const latin = buf.toString('latin1');
    const chunks: string[] = [];
    const matches = latin.match(/\(([^()]{3,200})\)\s*Tj/g) || [];
    for (const m of matches.slice(0, 400)) {
      const inner = m.replace(/^\(/, '').replace(/\)\s*Tj$/, '');
      if (/^[\x20-\x7E\u00A0-\u024F\s]+$/.test(inner)) {
        chunks.push(inner.trim());
      }
    }
    const joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
    return joined.slice(0, 8_000);
  }
  return '';
}

/**
 * Unified Omni-Modal Media Ingestion Pipeline.
 * Normalizes Image / Audio / Video / PDF / Text files across Facebook, Instagram,
 * Zalo OA, Telegram, Gmail, Google Drive, and Web Widget.
 * - Attaches live `image_url` / `input_audio` parts for the active DeepSI-M1 (Nemotron Omni) turn.
 * - Extracts secret-redacted text summaries for long-term encrypted MongoDB memory.
 */
export async function ingestIncomingAttachments(
  attachments: NormalizedAttachment[],
  options: {
    /** Cap total attachments processed per turn to control latency & token burn */
    maxAttachments?: number;
    /** When true, calls DeepSI-M1 Vision/OCR immediately to build a reusable text summary */
    summarizeImagesForMemory?: boolean;
  } = {}
): Promise<IngestedMediaResult> {
  const slice = attachments.slice(0, Math.max(1, options.maxAttachments ?? 4));
  if (slice.length === 0) {
    return {
      summaryText: '',
      activeTurnParts: [],
      mediaCount: 0,
      mediaTokensEstimate: 0,
      sensitiveWarning: false,
    };
  }

  const summaryLines: string[] = [];
  const activeTurnParts: DeepSIMessagePart[] = [];
  let totalTokens = 0;
  let sensitiveWarning = false;

  for (const att of slice) {
    const label = att.name || att.kind;

    if (att.kind === 'image') {
      const dl = await safeDownloadBinary(att);
      if (!dl.ok || !dl.buffer) {
        summaryLines.push(`[Ảnh: ${label} — không tải được tệp gốc]`);
        continue;
      }
      const normMime = dl.mimeType.startsWith('image/') ? dl.mimeType : 'image/jpeg';
      const dataUrl = `data:${normMime};base64,${dl.buffer.toString('base64')}`;

      // Pipeline DeepSI-V1 -> DeepSI-M1:
      // Try fast OCR via DeepSI-V1 first (PNG/JPEG only). If text is extracted cleanly,
      // pass text directly into DeepSI-M1 and skip resending heavy image base64 payload!
      let extractedNote = '';
      if (/^image\/(?:png|jpe?g)$/i.test(normMime)) {
        const ocr = await extractTextViaDeepSIOcr({ dataUrl }).catch(() => ({
          ok: false,
          text: '',
          tokensUsed: 0,
        }));
        if (ocr.ok && ocr.text) {
          const redacted = redactSensitiveSecrets(ocr.text).slice(0, 2400);
          if (redacted !== ocr.text.slice(0, 2400)) sensitiveWarning = true;
          extractedNote = redacted;
          totalTokens += estimateVietnameseTokens(redacted);
        }
      }

      // Only attach raw image_url for DeepSI-M1 Vision when V1 returned no text
      if (!extractedNote) {
        activeTurnParts.push({
          type: 'image_url',
          image_url: { url: dataUrl, detail: 'auto' },
        });
        totalTokens += 1_100;
      }

      if (!extractedNote && options.summarizeImagesForMemory) {
        const descRes = await callDeepSIM1({
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Tóm tắt ngắn gọn 1–3 câu nội dung ảnh này bằng tiếng Việt (sản phẩm, lỗi, hoặc thông tin bill chuyển khoản nếu có). Tuyệt đối KHÔNG chép lại số thẻ ngân hàng/CCCD/OTP.',
                },
                { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } },
              ],
            },
          ],
          reasoningMode: 'instruct',
          maxTokens: 2048,
          timeoutMs: 12_000,
        });
        if (descRes.ok && descRes.content) {
          extractedNote = redactSensitiveSecrets(descRes.content).slice(0, 600);
          totalTokens += estimateVietnameseTokens(extractedNote);
        }
      }

      summaryLines.push(
        extractedNote
          ? `[Nội dung ảnh "${label}" (DeepSI-V1 OCR)]:\n${extractedNote}`
          : `[Ảnh khách gửi: ${label} — AI đã tiếp nhận ảnh]`
      );
      continue;
    }

    if (att.kind === 'audio') {
      const dl = await safeDownloadBinary(att);
      if (!dl.ok || !dl.buffer) {
        summaryLines.push(`[Ghi âm/Audio: ${label} — không tải được tệp gốc]`);
        continue;
      }
      const format = inferAudioFormat(dl.mimeType, att.name);
      activeTurnParts.push({
        type: 'input_audio',
        input_audio: { data: dl.buffer.toString('base64'), format },
      });
      totalTokens += 450;
      summaryLines.push(
        `[Ghi âm/Voice khách gửi: ${label} (${Math.round(dl.buffer.byteLength / 1024)}KB) — AI đã nhận audio gốc qua Nemotron Omni]`
      );
      continue;
    }

    if (att.kind === 'video') {
      if (att.url && isAllowedMediaUrl(att.url)) {
        summaryLines.push(
          `[Video khách gửi: ${label} — AI đã ghi nhận tệp video từ ${att.sourcePlatform || 'kênh nhắn tin'}]`
        );
      } else {
        summaryLines.push(`[Video khách gửi: ${label}]`);
      }
      totalTokens += 250;
      continue;
    }

    // PDF / Plaintext / CSV / JSON / Office files
    const dl = await safeDownloadBinary(att);
    if (!dl.ok || !dl.buffer) {
      summaryLines.push(`[Tệp: ${label} — không tải được nội dung]`);
      continue;
    }

    let extracted = '';
    // DeepSI-V1 /v1/ocr strictly accepts PNG/JPEG data URLs only (skip wasted 400 on PDFs)
    extracted = extractReadableTextFromBuffer(dl.buffer, dl.mimeType, att.name);

    if (extracted) {
      const safe = redactSensitiveSecrets(extracted).slice(0, 8_000);
      if (safe !== extracted.slice(0, 8_000)) sensitiveWarning = true;
      summaryLines.push(`[Nội dung tệp "${label}"]\n${safe}`);
      totalTokens += estimateVietnameseTokens(safe);
    } else {
      summaryLines.push(
        `[Tệp đính kèm "${label}" (${dl.mimeType}, ${Math.round(dl.buffer.byteLength / 1024)}KB) — chưa trích xuất chữ tự động]`
      );
      totalTokens += 80;
    }
  }

  return {
    summaryText: summaryLines.join('\n\n'),
    activeTurnParts,
    mediaCount: slice.length,
    mediaTokensEstimate: totalTokens,
    sensitiveWarning,
  };
}
