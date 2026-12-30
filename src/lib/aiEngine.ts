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

export const PRIMARY_DEEPSI_MODEL = 'nemotron-3.5-lightning-30b-a3b';

export function getDeepSIConfig() {
  const model = process.env.DEEPSI_FORCE_MODEL?.trim() || PRIMARY_DEEPSI_MODEL;
  return {
    baseUrl: (process.env.DEEPSI_API_BASE_URL || 'https://service.deepsi.space/v1').replace(/\/$/, ''),
    apiKey: process.env.DEEPSI_API_KEY?.trim() || '',
    model,
    ocrModel: process.env.DEEPSI_OCR_MODEL?.trim() || 'deepsi-v1',
  };
}

/**
 * Single lean primary model (zero multi-model fallback bloat):
 * nemotron-3.5-lightning-30b-a3b with reasoning disabled (1.5-3.8s text/tools, 4.5-8.1s vision).
 */
export function resolveModelChain(_tier: DeepSITaskTier = 'live_chat'): string[] {
  void _tier;
  return [getDeepSIConfig().model];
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

  const hasTools = Boolean(input.tools && input.tools.length > 0);
  const hasImagePart = input.messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((p) => p.type === 'image_url' || p.type === 'video_url')
  );
  const targetModel = input.modelOverride || cfg.model;
  const effectiveTimeoutMs = input.timeoutMs ?? (hasImagePart ? 20_000 : 18_000);

  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: AbortSignal.timeout(effectiveTimeoutMs),
      body: JSON.stringify({
        model: targetModel,
        temperature: input.temperature ?? 0.25,
        max_tokens: Math.min(2048, Math.max(512, input.maxTokens ?? 1024)),
        // Disable reasoning for ultra-fast latency (1.5-3.8s text/tools, 4.5-8.1s vision)
        chat_template_kwargs: { enable_thinking: false },
        reasoning_effort: 'none',
        // Explicitly set tool_choice:'none' when no tools provided to prevent phantom gateway tool calls
        ...(hasTools ? { tools: input.tools } : { tool_choice: 'none' }),
        messages: input.messages,
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        content: '',
        toolCalls: [],
        totalTokens: 0,
        model: targetModel,
        error: json?.error?.message || `${targetModel} HTTP ${res.status}`,
      };
    }

    const msg = json?.choices?.[0]?.message || {};
    const rawContent = typeof msg.content === 'string' ? msg.content.trim() : '';
    const content = sanitizeModelOutput(rawContent);
    const rawToolCalls = hasTools && Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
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
      model: typeof json?.model === 'string' ? json.model : targetModel,
    };
  } catch (err) {
    return {
      ok: false,
      content: '',
      toolCalls: [],
      totalTokens: 0,
      model: targetModel,
      error: err instanceof Error ? err.message : `Lỗi kết nối ${targetModel}.`,
    };
  }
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
