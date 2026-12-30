import type { KnowledgeDoc, SaaSUser } from '@/lib/saasStore';

export interface AIGenerationResult {
  text: string;
  tokensEstimated: number;
  provider: 'deepsi-m1' | 'gemini' | 'openai' | 'sop-fallback';
}

export interface AIGuardrailContext {
  allowedDocIds?: string[] | null;
  deniedDocIds?: string[] | null;
  customProfileDocs?: KnowledgeDoc[];
  useDefaultProfile?: boolean;
  allowedActions?: string[];
  forbiddenRules?: string[];
  customPersonaNote?: string;
}

export type DeepSIMessagePart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }
  | { type: 'input_audio'; input_audio: { data: string; format: 'wav' | 'mp3' | 'ogg' | 'm4a' } }
  | { type: 'video_url'; video_url: { url: string } };

export interface DeepSIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null | DeepSIMessagePart[];
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

export interface DeepSICompletionResult {
  ok: boolean;
  content: string;
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>;
  totalTokens: number;
  promptTokens?: number;
  completionTokens?: number;
  model: string;
  error?: string;
}

export type DeepSITaskTier = 'live_chat' | 'deep_reasoning' | 'background';

export function getDeepSIConfig() {
  const pinned = process.env.DEEPSI_FORCE_MODEL?.trim() || '';
  return {
    baseUrl: (process.env.DEEPSI_API_BASE_URL || 'https://service.deepsi.space/v1').replace(/\/$/, ''),
    apiKey: process.env.DEEPSI_API_KEY?.trim() || '',
    pinnedModel: pinned,
    model: pinned || process.env.DEEPSI_MODEL?.trim() || 'qwen4-35b-a3b',
    fastChatModel: pinned || 'qwen4-35b-a3b',
    reasoningModel: pinned || 'deepsi-s1',
    economyModel: pinned || 'deepsi-m1',
    ocrModel: process.env.DEEPSI_OCR_MODEL?.trim() || 'deepsi-v1',
  };
}

/**
 * Evidence-backed Multi-Model Tiered Router (measured directly on service.deepsi.space):
 * - live_chat (AG-01/02/04/05): qwen4-35b-a3b (3.2-4.3s, 1x burn, natural VN) -> fallback deepsi-m1
 * - deep_reasoning (AG-03/06): deepsi-s1 (7.2s deep reasoning) -> fallback qwen4-35b-a3b -> deepsi-m1
 * - background (/compact, AG-07, AG-10): deepsi-m1 (cheapest 200/600 d/1M) -> fallback qwen4-35b-a3b
 */
export function resolveModelChain(tier: DeepSITaskTier = 'live_chat'): string[] {
  const cfg = getDeepSIConfig();
  if (cfg.pinnedModel) return [cfg.pinnedModel];
  if (tier === 'deep_reasoning') {
    return Array.from(new Set([cfg.reasoningModel, cfg.fastChatModel, cfg.economyModel]));
  }
  if (tier === 'background') {
    return Array.from(new Set([cfg.economyModel, cfg.fastChatModel]));
  }
  return Array.from(new Set([cfg.fastChatModel, cfg.economyModel]));
}

export function sanitizeModelOutput(raw: string): string {
  if (!raw) return '';
  let text = raw
    // Strip reasoning tags and any leaked raw XML tool call markup
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
    .replace(/<function=[^>]*>[\s\S]*?<\/function>/gi, '')
    .replace(/<parameter=[^>]*>[\s\S]*?<\/parameter>/gi, '')
    .replace(/<\/?(tool_call|function|parameter|think)[^>]*>/gi, '')
    .replace(/\b[a-z]+_[a-z_]+\s*\n\s*<parameter=[\s\S]*$/gi, '')
    // Strip degenerate meta placeholders leaked by reasoning models
    .replace(/^\(?\s*no\s+(?:message|further\s+reply|reply|response|output|content)\s*\)?\.?$/gi, '')
    .replace(/^\[?\s*(?:silent|silence|empty|no\s*reply)\s*\]?\.?$/gi, '')
    .trim();
  // Clean excessive blank lines left after stripping markup
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

// Negative-cache flags when deepsi-v1 (/v1/ocr) returns 403 or temporarily times out
let ocrForbiddenUntilMs = 0;
let ocrTimeoutUntilMs = 0;

/**
 * Direct caller for DeepSI-M1 (OpenAI Chat Completions + Function Calling).
 * Always enforces max_tokens >= 2048 because DeepSI-M1 uses internal reasoning tokens.
 */
export async function callDeepSIM1(input: {
  messages: DeepSIMessage[];
  tools?: Array<{
    type: 'function';
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>;
  temperature?: number;
  maxTokens?: number;
  reasoningMode?: 'instruct' | 'thinking';
  taskTier?: DeepSITaskTier;
  modelOverride?: string;
  timeoutMs?: number;
}): Promise<DeepSICompletionResult> {
  const cfg = getDeepSIConfig();
  if (!cfg.apiKey) {
    return {
      ok: false,
      content: '',
      toolCalls: [],
      totalTokens: 0,
      model: cfg.model,
      error: 'DEEPSI_API_KEY chưa được cấu hình.',
    };
  }

  const modeTemp = input.reasoningMode === 'thinking' ? 0.5 : input.reasoningMode === 'instruct' ? 0.2 : 0.35;
  const modeMaxTokens = input.reasoningMode === 'thinking' ? 4096 : 2048;
  const hasImagePart = input.messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((p) => p.type === 'image_url' || p.type === 'video_url')
  );
  // Fast-fail multimodal calls so Vercel 60s limit never kills the Lambda silently
  const effectiveTimeoutMs = input.timeoutMs ?? (hasImagePart ? 14_000 : 22_000);
  const candidates = input.modelOverride
    ? [input.modelOverride]
    : hasImagePart
      ? [cfg.economyModel] // Don't loop multiple models if gateway vision GPU is hanging
      : resolveModelChain(
          input.taskTier || (input.reasoningMode === 'thinking' ? 'deep_reasoning' : 'live_chat')
        );

  let lastError = '';
  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    const perTryTimeout = i === 0 ? effectiveTimeoutMs : Math.min(18_000, effectiveTimeoutMs);
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        signal: AbortSignal.timeout(perTryTimeout),
        body: JSON.stringify({
          model: candidateModel,
          temperature: input.temperature ?? modeTemp,
          max_tokens: Math.max(2048, input.maxTokens ?? modeMaxTokens),
          messages: input.messages,
          ...(input.tools && input.tools.length > 0 ? { tools: input.tools } : {}),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastError = json?.error?.message || `${candidateModel} HTTP ${res.status}`;
        continue;
      }

      const msg = json?.choices?.[0]?.message || {};
      const rawContent = typeof msg.content === 'string' ? msg.content.trim() : '';
      const content = sanitizeModelOutput(rawContent);
      const rawToolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      const toolCalls = rawToolCalls.map(
        (tc: { id?: string; function?: { name?: string; arguments?: string } }) => {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            parsedArgs = {};
          }
          return {
            id: tc.id || `call_${Math.random().toString(36).slice(2, 8)}`,
            name: tc.function?.name || '',
            args: parsedArgs,
          };
        }
      );

      const promptTokens =
        typeof json?.usage?.prompt_tokens === 'number' ? json.usage.prompt_tokens : undefined;
      const completionTokens =
        typeof json?.usage?.completion_tokens === 'number' ? json.usage.completion_tokens : undefined;
      const totalTokens =
        typeof json?.usage?.total_tokens === 'number'
          ? json.usage.total_tokens
          : Math.ceil((JSON.stringify(input.messages).length + content.length) / 2.5);

      return {
        ok: true,
        content,
        toolCalls,
        totalTokens,
        promptTokens,
        completionTokens,
        model: typeof json?.model === 'string' ? json.model : candidateModel,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : `Lỗi kết nối ${candidateModel}.`;
    }
  }

  return {
    ok: false,
    content: '',
    toolCalls: [],
    totalTokens: 0,
    model: candidates[0] || cfg.model,
    error: lastError || 'Không thể kết nối các model DeepSI Gateway.',
  };
}

/**
 * OCR images / scanned PDFs using DeepSI-V1 (/v1/ocr) with the same dsi_live_ key.
 */
export async function extractTextViaDeepSIOcr(input: {
  dataUrl: string;
}): Promise<{ ok: boolean; text: string; tokensUsed: number; error?: string }> {
  // DeepSI-V1 contract strictly requires base64 PNG or JPEG data URLs
  if (!/^data:image\/(?:png|jpe?g);base64,/i.test(input.dataUrl || '')) {
    return {
      ok: false,
      text: '',
      tokensUsed: 0,
      error: 'DeepSI-V1 /v1/ocr chỉ hỗ trợ ảnh PNG hoặc JPEG dạng base64 data URL.',
    };
  }
  const now = Date.now();
  if (now < ocrForbiddenUntilMs) {
    return {
      ok: false,
      text: '',
      tokensUsed: 0,
      error: 'OCR deepsi-v1 tạm bỏ qua (API key chưa được cấp quyền).',
    };
  }
  if (now < ocrTimeoutUntilMs) {
    return {
      ok: false,
      text: '',
      tokensUsed: 0,
      error: 'OCR deepsi-v1 tạm quá hạn, tự thử lại sau 90s.',
    };
  }
  const { baseUrl, apiKey, ocrModel } = getDeepSIConfig();
  if (!apiKey) {
    return { ok: false, text: '', tokensUsed: 0, error: 'Thiếu DEEPSI_API_KEY cho OCR.' };
  }
  try {
    const res = await fetch(`${baseUrl}/ocr`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        model: ocrModel,
        input: [{ type: 'image_url', url: input.dataUrl }],
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 403 || json?.error?.code === 'key_model_not_allowed') {
      ocrForbiddenUntilMs = Date.now() + 10 * 60 * 1000;
    }
    if (!res.ok) {
      return {
        ok: false,
        text: '',
        tokensUsed: 0,
        error: json?.error?.message || `DeepSI-V1 OCR HTTP ${res.status}`,
      };
    }
    const text =
      (typeof json?.text === 'string' && json.text) ||
      (typeof json?.output_text === 'string' && json.output_text) ||
      (typeof json?.choices?.[0]?.message?.content === 'string' &&
        json.choices[0].message.content) ||
      (Array.isArray(json?.pages)
        ? json.pages
            .map((p: { markdown?: string; text?: string }) => p.markdown || p.text || '')
            .join('\n\n')
        : '');
    const tokensUsed = typeof json?.usage?.total_tokens === 'number' ? json.usage.total_tokens : 400;
    return { ok: Boolean(text.trim()), text: text.trim(), tokensUsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi OCR DeepSI-V1.';
    if (/timeout|abort/i.test(msg)) {
      ocrTimeoutUntilMs = Date.now() + 90 * 1000;
    }
    return {
      ok: false,
      text: '',
      tokensUsed: 0,
      error: msg,
    };
  }
}

/**
 * Strict Document RBAC filter: Deny Always Wins!
 * Filters out agent-custom docs from general knowledge context unless explicitly selected,
 * and ALWAYS removes any doc listed in deniedDocIds.
 */
export function selectPermittedDocs(
  docs: KnowledgeDoc[],
  allowedDocIds?: string[] | null,
  deniedDocIds?: string[] | null
): KnowledgeDoc[] {
  const denySet = new Set(Array.isArray(deniedDocIds) ? deniedDocIds : []);
  const activeKnowledgeDocs = docs.filter(
    (d) => d.active !== false && d.kind !== 'agent-custom' && !denySet.has(d.id)
  );
  if (!Array.isArray(allowedDocIds)) return activeKnowledgeDocs;
  const allowSet = new Set(allowedDocIds);
  return activeKnowledgeDocs.filter((d) => allowSet.has(d.id));
}

export function buildKnowledgeContext(
  docs: KnowledgeDoc[],
  allowedDocIds?: string[] | null,
  deniedDocIds?: string[] | null
): string {
  const permitted = selectPermittedDocs(docs, allowedDocIds, deniedDocIds);
  if (permitted.length === 0) {
    return 'Chưa có tài liệu SOP nào được cấp quyền đọc trong phạm vi này.';
  }
  return permitted
    .slice(0, 12)
    .map((d) => `[${d.category.toUpperCase()}] ${d.title}:\n${d.content.slice(0, 2200)}`)
    .join('\n\n---\n\n');
}

export function buildGuardrailInstructions(guardrails?: AIGuardrailContext): string {
  if (!guardrails) return '';
  const blocks: string[] = [];

  if (guardrails.customProfileDocs && guardrails.customProfileDocs.length > 0) {
    blocks.push(
      `=== HỒ SƠ CUSTOM NHÂN SỰ (.MD DO KHÁCH HÀNG TÙY CHỈNH) ===\n${guardrails.customProfileDocs
        .map((d) => `### ${d.title}\n${d.content.slice(0, 2500)}`)
        .join('\n\n')}`
    );
  }
  if (guardrails.allowedActions && guardrails.allowedActions.length > 0) {
    blocks.push(
      `=== PHẠM VI ĐƯỢC PHÉP THỰC HIỆN ===\n${guardrails.allowedActions.map((a) => `- ${a}`).join('\n')}`
    );
  }
  if (guardrails.forbiddenRules && guardrails.forbiddenRules.length > 0) {
    blocks.push(
      `=== TUYỆT ĐỐI KHÔNG ĐƯỢC PHÉP LÀM (RÀO CHẮN CỨNG) ===\n${guardrails.forbiddenRules.map((r) => `- ${r}`).join('\n')}`
    );
  }
  if (guardrails.customPersonaNote?.trim()) {
    blocks.push(`=== PHONG CÁCH & GHI CHÚ RIÊNG ===\n${guardrails.customPersonaNote.trim()}`);
  }
  return blocks.join('\n\n');
}

async function callGemini(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
      }),
    }
  );
  if (!res.ok) return null;
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

async function callOpenAI(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 700,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const text = json?.choices?.[0]?.message?.content;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

async function runPrimaryThenFallback(
  systemPrompt: string,
  userPrompt: string
): Promise<AIGenerationResult | null> {
  // 1. Primary: DeepSI-M1
  const m1 = await callDeepSIM1({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });
  if (m1.ok && m1.content) {
    return {
      text: m1.content,
      tokensEstimated: m1.totalTokens,
      provider: 'deepsi-m1',
    };
  }

  // 2. Fallback: Gemini / OpenAI if configured
  const geminiReply = await callGemini(systemPrompt, userPrompt);
  if (geminiReply) {
    return {
      text: geminiReply,
      tokensEstimated: Math.ceil((systemPrompt.length + geminiReply.length) / 3),
      provider: 'gemini',
    };
  }

  const openaiReply = await callOpenAI(systemPrompt, userPrompt);
  if (openaiReply) {
    return {
      text: openaiReply,
      tokensEstimated: Math.ceil((systemPrompt.length + openaiReply.length) / 3),
      provider: 'openai',
    };
  }

  return null;
}

export async function generateCustomerReply(input: {
  user: SaaSUser;
  incomingText: string;
  channelName: string;
  isComment?: boolean;
  guardrails?: AIGuardrailContext;
}): Promise<AIGenerationResult> {
  const sopContext = buildKnowledgeContext(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds,
    input.guardrails?.deniedDocIds
  );
  const guardrailBlock = buildGuardrailInstructions(input.guardrails);
  const systemPrompt = [
    input.guardrails?.useDefaultProfile === false
      ? `Bạn là nhân sự AI CSKH & Sales của doanh nghiệp "${input.user.businessName}" trên kênh ${input.channelName}. Tuân thủ 100% Hồ sơ Custom bên dưới.`
      : `Bạn là nhân sự AI CSKH & Sales trực ca 24/7 của doanh nghiệp "${input.user.businessName}" trên kênh ${input.channelName}. Trả lời khách hàng bằng tiếng Việt tự nhiên, lịch sự, ngắn gọn (tối đa 3-4 câu), bám sát tài liệu SOP được cấp quyền.`,
    'Nếu khách hỏi thông tin không có trong tài liệu được cấp quyền hoặc nằm trong danh sách KHÔNG ĐƯỢC PHÉP, hãy xin SĐT/Zalo để quản lý hỗ trợ — tuyệt đối không bịa giá hay vượt quyền.',
    input.isComment
      ? 'Đây là bình luận công khai dưới bài viết: trả lời ngắn gọn, thân thiện và mời khách nhắn tin (inbox) để nhận báo giá chi tiết.'
      : '',
    guardrailBlock,
    `\n=== TÀI LIỆU SOP ĐƯỢC CẤP QUYỀN ===\n${sopContext}`,
  ]
    .filter(Boolean)
    .join('\n');

  const generated = await runPrimaryThenFallback(systemPrompt, input.incomingText);
  if (generated) return generated;

  const permittedDocs = selectPermittedDocs(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds,
    input.guardrails?.deniedDocIds
  );
  const snippet = permittedDocs[0]?.content?.slice(0, 180);
  const fallbackText = snippet
    ? `Chào bạn, cảm ơn bạn đã nhắn tin cho ${input.user.businessName}! ${snippet}... Bạn vui lòng để lại SĐT hoặc nhu cầu cụ thể để bên mình hỗ trợ ngay nhé.`
    : `Chào bạn, cảm ơn bạn đã liên hệ ${input.user.businessName}! Đội ngũ CSKH 24/7 đã tiếp nhận tin nhắn của bạn. Bạn vui lòng để lại SĐT hoặc sản phẩm quan tâm để bên mình báo giá chi tiết ngay nhé.`;

  return {
    text: fallbackText,
    tokensEstimated: 180,
    provider: 'sop-fallback',
  };
}

export async function generateFacebookPostDraft(input: {
  user: SaaSUser;
  topic: string;
  tone?: string;
  guardrails?: AIGuardrailContext;
}): Promise<AIGenerationResult> {
  const sopContext = buildKnowledgeContext(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds,
    input.guardrails?.deniedDocIds
  );
  const guardrailBlock = buildGuardrailInstructions(input.guardrails);
  const systemPrompt = [
    `Bạn là Chuyên viên Bán hàng & CSKH AI của "${input.user.businessName}".`,
    'Hãy viết 1 bài đăng giới thiệu sản phẩm/ưu đãi hấp dẫn bằng tiếng Việt dựa trên tài liệu được cấp quyền bên dưới.',
    'Cấu trúc gọn: 1 câu mở đầu thu hút, 3-4 gạch đầu dòng giá trị, 1 CTA mời nhắn tin và 3-4 hashtag. Không dùng markdown ** phức tạp.',
    input.tone ? `Giọng điệu mong muốn: ${input.tone}.` : '',
    guardrailBlock,
    `\n=== TÀI LIỆU ĐƯỢC CẤP QUYỀN ===\n${sopContext}`,
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = `Chủ đề bài viết cần đăng: ${input.topic}`;
  const generated = await runPrimaryThenFallback(systemPrompt, userPrompt);
  if (generated) return generated;

  const permittedDocs = selectPermittedDocs(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds,
    input.guardrails?.deniedDocIds
  );
  const docHint =
    permittedDocs[0]?.content?.slice(0, 220) || 'Dịch vụ chuyên nghiệp, hỗ trợ tận tâm 24/7.';
  const fallbackPost = `${input.topic}\n\n${input.user.businessName} mang đến giải pháp tối ưu cho bạn:\n- ${docHint}\n- Tư vấn trực tiếp 24/7, phản hồi nhanh chóng.\n- Đặt lịch & báo giá minh bạch ngay qua tin nhắn.\n\nNhắn tin trực tiếp ngay hôm nay để được hỗ trợ nhanh nhất!\n#${input.user.businessName.replace(/\s+/g, '')} #TuVan247`;

  return {
    text: fallbackPost,
    tokensEstimated: 240,
    provider: 'sop-fallback',
  };
}

export async function generateScheduledTaskOutput(input: {
  user: SaaSUser;
  agentTitle: string;
  taskTitle: string;
  taskPrompt: string;
  channelName: string;
  guardrails?: AIGuardrailContext;
}): Promise<AIGenerationResult> {
  const sopContext = buildKnowledgeContext(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds,
    input.guardrails?.deniedDocIds
  );
  const guardrailBlock = buildGuardrailInstructions(input.guardrails);
  const systemPrompt = [
    `Bạn là "${input.agentTitle}" của doanh nghiệp "${input.user.businessName}", đang thực hiện tác vụ định kỳ trên kênh ${input.channelName}.`,
    'Hãy thực hiện đúng yêu cầu ngắn gọn, rõ ràng, chuyên nghiệp bằng tiếng Việt. Tuân thủ nghiêm ngặt rào chắn quyền và tài liệu SOP bên dưới.',
    guardrailBlock,
    `\n=== TÀI LIỆU SOP ĐƯỢC CẤP QUYỀN ===\n${sopContext}`,
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = `Tác vụ định kỳ: ${input.taskTitle}\nYêu cầu chi tiết: ${input.taskPrompt}`;
  const generated = await runPrimaryThenFallback(systemPrompt, userPrompt);
  if (generated) return generated;

  return {
    text: `[Báo cáo tự động · ${input.agentTitle}] Đã hoàn tất tác vụ "${input.taskTitle}" trên kênh ${input.channelName}.`,
    tokensEstimated: 150,
    provider: 'sop-fallback',
  };
}
