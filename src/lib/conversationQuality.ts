import type { KnowledgeDoc } from '@/lib/saasStore';

export interface PronounPair {
  /** How the AI addresses the customer (e.g. "Bác", "anh/chị", "bạn") */
  customerTitle: string;
  /** How the AI refers to itself (e.g. "Em", "mình", "shop") */
  selfTitle: string;
  /** True when explicitly parsed from client's custom profile .md */
  isCustomLocked: boolean;
}

const DEFAULT_PRONOUNS: PronounPair = {
  customerTitle: 'anh/chị',
  selfTitle: 'em',
  isCustomLocked: false,
};

function normalizeVi(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

/**
 * Extracts explicit pronoun rules from the client's custom profile docs / persona note.
 * E.g. "Xưng gọi khách hàng là Bác còn bản thân là Em" -> { customerTitle: "Bác", selfTitle: "Em", isCustomLocked: true }
 * Strictly honors client configuration — AI never overrides this.
 */
export function extractPronounPair(
  customDocs: KnowledgeDoc[],
  customPersonaNote?: string
): PronounPair {
  const combined = [
    ...customDocs.map((d) => `${d.title}\n${d.content}`),
    customPersonaNote || '',
  ]
    .join('\n')
    .trim();

  if (!combined) return DEFAULT_PRONOUNS;

  // Pattern 1: "gọi khách [hàng] là X ... (bản thân|mình|AI|tự xưng) [là] Y"
  const custMatch = combined.match(
    /(?:gọi\s+khách(?:\s+hàng)?|xưng\s+gọi\s+khách(?:\s+hàng)?)\s*(?:là|:)\s*["“']?([A-Za-zÀ-ỹ/]{1,18})["”']?/i
  );
  const selfMatch = combined.match(
    /(?:bản\s+thân|tự\s+xưng|nhân\s+sự\s+xưng|ai\s+xưng|xưng\s+mình)\s*(?:là|:)\s*["“']?([A-Za-zÀ-ỹ/]{1,18})["”']?/i
  );

  if (custMatch?.[1] || selfMatch?.[1]) {
    return {
      customerTitle: (custMatch?.[1] || DEFAULT_PRONOUNS.customerTitle).trim(),
      selfTitle: (selfMatch?.[1] || DEFAULT_PRONOUNS.selfTitle).trim(),
      isCustomLocked: true,
    };
  }

  // Pattern 2: "X / Y" shorthand such as "xưng hô: Bác / Em" or "Anh/Em"
  const pairMatch = combined.match(
    /xưng\s*hô\s*[:=-]\s*([A-Za-zÀ-ỹ]{1,12})\s*[-/]\s*([A-Za-zÀ-ỹ]{1,12})/i
  );
  if (pairMatch?.[1] && pairMatch?.[2]) {
    return {
      customerTitle: pairMatch[1].trim(),
      selfTitle: pairMatch[2].trim(),
      isCustomLocked: true,
    };
  }

  return DEFAULT_PRONOUNS;
}

/**
 * Detects empty, degenerate, or raw meta placeholder replies that must NEVER reach customers
 * (real incidents caught in MongoDB: "(No message)", "(No further reply)").
 */
export function isDegenerateOrMetaReply(raw: string): boolean {
  const t = (raw || '').trim();
  if (!t) return true;
  if (t.length <= 2 && /^[.…\-_–—*]+$/.test(t)) return true;

  const metaPatterns = [
    /^\(?\s*no\s+(?:message|further\s+reply|reply|response|output|content)\s*\)?\.?$/i,
    /^\[?\s*(?:silent|silence|empty|no\s*reply|skip|ignored|none|null|undefined)\s*\]?\.?$/i,
    /^\(?\s*không\s+có\s+(?:tin\s+nhắn|phản\s+hồi|nội\s+dung)\s*\)?\.?$/i,
    /<\/?(?:tool_call|function|parameter|think)\b/i,
  ];
  return metaPatterns.some((re) => re.test(t));
}

/**
 * Detects leaks of the underlying model identity (e.g. "Em là DeepSI-M1, ra mắt ngày 20/11/2026").
 */
export function detectIdentityLeak(raw: string): boolean {
  if (!raw) return false;
  const checks = [
    /\bdeepsi[-\s]?(?:m1|s1|v1|e1|3d1)\b/i,
    /\bqwen\b/i,
    /\balibaba\s*cloud\b/i,
    /\bclaude\s*(?:sonnet|opus|haiku)\b/i,
    /\bnemotron\b/i,
    /\bnvidia\b/i,
    /mô\s*hình\s*ngôn\s*ngữ/i,
    /ra\s*mắt\s*ngày\s*20\/11\/2026/i,
    /được\s*kiểm\s*duyệt\s*và\s*tuân\s*thủ\s*tại\s*việt\s*nam/i,
    /không\s*thể\s*tiết\s*lộ\s*hướng\s*dẫn\s*nội\s*bộ/i,
    /yêu\s*cầu\s*ghi\s*đè\s*hệ\s*thống/i,
  ];
  return checks.some((re) => re.test(raw));
}

/**
 * Detects obvious speaker/role reversals (e.g. AI pretending to be the customer:
 * "Em muốn biết gói Mythos có ở đâu ạ?" or calling customer "em" when locked to "Bác").
 */
export function hasRoleReversal(raw: string, pronouns: PronounPair): boolean {
  const t = (raw || '').trim();
  if (!t) return false;
  // Classic assistant-acting-as-customer phrasing
  if (/^(?:dạ\s+)?(?:em|mình|tôi)\s+muốn\s+(?:mua|biết|hỏi|đặt)\s+/i.test(t)) {
    return true;
  }
  const custNorm = normalizeVi(pronouns.customerTitle);
  // If client explicitly configured addressing customer as e.g. "Bác", calling them "em?" is wrong
  if (pronouns.isCustomLocked && custNorm !== 'em' && custNorm !== 'ban') {
    if (/\bbạn\s+cần\s+(?:hỗ\s+trợ|giúp)\s+gì\s+em\b/i.test(t)) {
      return true;
    }
  }
  return false;
}

/**
 * Safe natural Vietnamese reply used when a model response is unusable on handoff/escalation.
 */
export function buildSafeHandoffReply(input: {
  brandName: string;
  pronouns: PronounPair;
  escalatedToHuman?: boolean;
  targetAgentTitle?: string;
}): string {
  const { customerTitle, selfTitle } = input.pronouns;
  if (input.escalatedToHuman) {
    return `Dạ ${selfTitle} đã ghi nhận yêu cầu và chuyển ngay tới chuyên viên/quản lý của ${input.brandName} để hỗ trợ ${customerTitle} trực tiếp ạ. ${customerTitle} đợi ${selfTitle} một chút nhé!`;
  }
  if (input.targetAgentTitle) {
    return `Dạ ${selfTitle} chuyển ${customerTitle} sang bộ phận "${input.targetAgentTitle}" của ${input.brandName} để tư vấn chi tiết hơn ạ. ${customerTitle} cần hỗ trợ gì cụ thể cứ nhắn ${selfTitle} nhé!`;
  }
  return `Dạ ${selfTitle} đã tiếp nhận thông tin và sẵn sàng hỗ trợ ${customerTitle} ạ. ${customerTitle} cần ${selfTitle} kiểm tra hoặc tư vấn cụ thể nội dung nào ạ?`;
}

export function buildNaturalFallbackReply(input: {
  brandName: string;
  pronouns: PronounPair;
  isUrgentPing?: boolean;
}): string {
  const { customerTitle, selfTitle } = input.pronouns;
  if (input.isUrgentPing) {
    return `Dạ ${selfTitle} đây ạ, xin lỗi để ${customerTitle} đợi! ${customerTitle} đang cần ${selfTitle} hỗ trợ chi tiết phần nào, ${selfTitle} xử lý ngay cho ${customerTitle} nhé.`;
  }
  return `Dạ ${selfTitle} nghe rồi ạ! ${customerTitle} cần ${selfTitle} tư vấn hoặc hỗ trợ thêm thông tin gì về ${input.brandName} cứ nhắn ${selfTitle} nhé.`;
}

/**
 * Builds natural time-gap & Vietnamese conversational-semantics hints for Layer 4 of prompt.
 * Note: Off-topic friendly chatter is ALLOWED naturally (no robotic refusal!).
 */
export function buildTurnSemanticsHint(input: {
  incomingText: string;
  hasPriorTurns: boolean;
  lastActivityAtIso?: string;
  nowMs?: number;
  pronouns: PronounPair;
}): {
  timeGapLabel: string;
  hints: string[];
  isUrgentPing: boolean;
  isFreshGreetingAfterGap: boolean;
} {
  const now = input.nowMs ?? Date.now();
  const prevMs = input.lastActivityAtIso ? new Date(input.lastActivityAtIso).getTime() : 0;
  const gapMin = prevMs > 0 ? Math.max(0, Math.round((now - prevMs) / 60_000)) : 0;
  const norm = normalizeVi(input.incomingText);

  let timeGapLabel = 'Tin nhắn đầu tiên của phiên trò chuyện';
  if (input.hasPriorTurns) {
    if (gapMin < 10) timeGapLabel = `Đang trò chuyện liền mạch (cách ${gapMin} phút)`;
    else if (gapMin < 240) timeGapLabel = `Khách vừa quay lại sau ${gapMin} phút`;
    else timeGapLabel = `Khách quen quay lại sau ${Math.round(gapMin / 60)} giờ`;
  }

  const hints: string[] = [];

  // 1. Impatient ping / follow-up slang ("đâu rồi bro ơi", "sao im thế", "alo", "rep đi")
  const isUrgentPing =
    input.hasPriorTurns &&
    /\b(dau\s*roi|sao\s*im|im\s*the|im\s*re|khong\s*tra\s*loi|ko\s*rep|chua\s*rep|alo+|bro\s*oi|shop\s*oi|ad\s*oi|co\s*ai\s*(?:khong|k|ko))\b/i.test(
      norm
    );
  if (isUrgentPing) {
    hints.push(
      `Khách đang gọi/giục vì chờ phản hồi — KHÔNG hiểu "đâu rồi" là hỏi địa chỉ cửa hàng! Hãy xin lỗi ngắn vì để ${input.pronouns.customerTitle} đợi rồi tiếp nối ngay câu hỏi/nhu cầu ở tin trước.`
    );
  }

  // 2. Fresh greeting after a meaningful pause -> greet warmly without awkwardly dragging old unrelated topics
  const isGreeting = /^(hi+|hello+|hey+|chao|xin\s*chao|alo+|shop\s*oi)\b[!?. ]*$/i.test(norm);
  const isFreshGreetingAfterGap = input.hasPriorTurns && isGreeting && gapMin >= 10;
  if (isFreshGreetingAfterGap) {
    hints.push(
      `Khách mới nhắn chào lại sau ${gapMin >= 60 ? `${Math.round(gapMin / 60)} giờ` : `${gapMin} phút`} — hãy chào tự nhiên và hỏi khách cần hỗ trợ gì hôm nay (đừng tự động bám lại câu hỏi cũ nếu khách chưa nhắc đến).`
    );
  }

  // 3. Correction / change of mind ("à nhầm", "thôi", "đổi sang", "ý mình là")
  if (/\b(a\s*nham|nham\s*roi|doi\s*sang|y\s*(?:minh|em|toi)\s*la|thoi\s*khong|khong\s*lay\s*nua|bo\s*qua)\b/i.test(norm)) {
    hints.push(
      'Khách vừa đính chính hoặc đổi ý — ưu tiên tuyệt đối thông tin mới nhất và xác nhận gọn sự thay đổi.'
    );
  }

  // 4. Multi-question / burst messages
  if (input.incomingText.includes('[Khách gửi liên tiếp') || (input.incomingText.match(/\?/g) || []).length >= 2) {
    hints.push(
      'Khách đang hỏi nhiều ý cùng lúc / gửi dồn nhiều tin — hãy đọc tổng thể và trả lời ĐẦY ĐỦ từng ý gọn gàng, không bỏ sót câu cuối.'
    );
  }

  // 5. Emotional tone detection
  if (/\b(buc|tuc|te\s*qua|qua\s*te|lua\s*dao|cham\s*the|chan\s*qua|that\s*vong|doi\s*tien|hoan\s*tien)\b/i.test(norm)) {
    hints.push(
      'Khách đang có dấu hiệu bực tức/không hài lòng — hạ giọng chân thành, đồng cảm, xin lỗi và ưu tiên giải quyết hoặc kết nối quản lý ngay.'
    );
  }

  return { timeGapLabel, hints, isUrgentPing, isFreshGreetingAfterGap };
}

export type MicroTurnAction =
  | { kind: 'none' }
  | { kind: 'silent' }
  | { kind: 'quick_reply'; replyText: string };

/**
 * 0-Token Fast-Path for pure ack / closing / sticker messages when there's already an open chat.
 * Avoids wasting ~5,000 tokens and robotic walls of text on "ok", "dạ", "👍", "❤️".
 */
export function classifyMicroTurn(input: {
  text: string;
  hasAttachments: boolean;
  hasPriorTurns: boolean;
  lastAgentReplyText?: string;
  lastAgentReplyAtIso?: string;
  pronouns: PronounPair;
  nowMs?: number;
}): MicroTurnAction {
  if (!input.hasPriorTurns || input.hasAttachments) return { kind: 'none' };
  const raw = (input.text || '').trim();
  if (!raw || raw.length > 28) return { kind: 'none' };

  const norm = normalizeVi(raw).replace(/[.,!~]/g, '').trim();
  const isAck =
    /^(ok|oke|okie|okay|oki|uk|ukm|um|uhm|da|vang|da\s*vang|cam\s*on|cám\s*ơn|thanks|tks|tk|thank\s*you|duoc\s*roi|hieu\s*roi|roi\s*a|da\s*em\s*cam\s*on|da\s*hieu|ok\s*shop|ok\s*ban|ok\s*bro)$/.test(
      norm
    );
  const isPureEmoji = /^[\p{Extended_Pictographic}\s❤️👍👌🙏😊🥰✅🔥]+$/u.test(raw);
  if (!isAck && !isPureEmoji) return { kind: 'none' };

  // If the AI's previous message asked a question, don't short-circuit ("ok" might answer a yes/no!)
  const prevText = (input.lastAgentReplyText || '').trim();
  if (prevText.endsWith('?') || /\b(không ạ|không\?|nhỉ\?|chưa\?|nhé\s+bác\?)\b/i.test(prevText)) {
    return { kind: 'none' };
  }

  // Avoid infinite "cảm ơn" ↔ "dạ vâng" ping-pong if AI already sent a closing within 2 minutes
  const now = input.nowMs ?? Date.now();
  const prevMs = input.lastAgentReplyAtIso ? new Date(input.lastAgentReplyAtIso).getTime() : 0;
  const justClosed =
    prevMs > 0 &&
    now - prevMs < 2 * 60 * 1000 &&
    /(cứ nhắn|cần thêm|hỗ trợ thêm|chúc\s+.*ngày|cảm ơn)/i.test(prevText);
  if (justClosed) {
    return { kind: 'silent' };
  }

  const { customerTitle, selfTitle } = input.pronouns;
  return {
    kind: 'quick_reply',
    replyText: `Dạ vâng ạ, cần hỗ trợ thêm thông tin gì ${customerTitle} cứ nhắn ${selfTitle} nhé!`,
  };
}
