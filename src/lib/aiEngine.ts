import type { KnowledgeDoc, SaaSUser } from '@/lib/saasStore';

export interface AIGenerationResult {
  text: string;
  tokensEstimated: number;
  provider: 'gemini' | 'openai' | 'sop-fallback';
}

export interface AIGuardrailContext {
  allowedDocIds?: string[] | null;
  allowedActions?: string[];
  forbiddenRules?: string[];
  customPersonaNote?: string;
}

function selectPermittedDocs(docs: KnowledgeDoc[], allowedDocIds?: string[] | null): KnowledgeDoc[] {
  const activeDocs = docs.filter((d) => d.active !== false);
  if (!Array.isArray(allowedDocIds)) return activeDocs;
  const allowSet = new Set(allowedDocIds);
  return activeDocs.filter((d) => allowSet.has(d.id));
}

function buildKnowledgeContext(docs: KnowledgeDoc[], allowedDocIds?: string[] | null): string {
  const permitted = selectPermittedDocs(docs, allowedDocIds);
  if (permitted.length === 0) {
    return 'Chưa có tài liệu SOP nào được cấp quyền đọc trong phạm vi này.';
  }
  return permitted
    .slice(0, 8)
    .map((d) => `[${d.category.toUpperCase()}] ${d.title}:\n${d.content.slice(0, 1500)}`)
    .join('\n\n---\n\n');
}

function buildGuardrailInstructions(guardrails?: AIGuardrailContext): string {
  if (!guardrails) return '';
  const blocks: string[] = [];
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

export async function generateCustomerReply(input: {
  user: SaaSUser;
  incomingText: string;
  channelName: string;
  isComment?: boolean;
  guardrails?: AIGuardrailContext;
}): Promise<AIGenerationResult> {
  const sopContext = buildKnowledgeContext(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds
  );
  const guardrailBlock = buildGuardrailInstructions(input.guardrails);
  const systemPrompt = [
    `Bạn là nhân sự AI trực ca 24/7 của doanh nghiệp "${input.user.businessName}" trên kênh ${input.channelName}.`,
    'Trả lời khách hàng bằng tiếng Việt tự nhiên, lịch sự, ngắn gọn (tối đa 3-4 câu), đúng theo tài liệu SOP bên dưới.',
    'Nếu khách hỏi thông tin không có trong tài liệu hoặc nằm trong danh sách KHÔNG ĐƯỢC PHÉP, hãy xin SĐT/Zalo để quản lý hỗ trợ trực tiếp — tuyệt đối không bịa giá hay vượt quyền.',
    input.isComment
      ? 'Đây là bình luận công khai dưới bài viết Fanpage: hãy trả lời ngắn gọn, thân thiện và mời khách nhắn tin (inbox) để nhận báo giá chi tiết.'
      : '',
    guardrailBlock,
    `\n=== TÀI LIỆU SOP ĐƯỢC CẤP QUYỀN ===\n${sopContext}`,
  ]
    .filter(Boolean)
    .join('\n');

  const geminiReply = await callGemini(systemPrompt, input.incomingText);
  if (geminiReply) {
    return {
      text: geminiReply,
      tokensEstimated: Math.ceil((systemPrompt.length + geminiReply.length) / 3),
      provider: 'gemini',
    };
  }

  const openaiReply = await callOpenAI(systemPrompt, input.incomingText);
  if (openaiReply) {
    return {
      text: openaiReply,
      tokensEstimated: Math.ceil((systemPrompt.length + openaiReply.length) / 3),
      provider: 'openai',
    };
  }

  const permittedDocs = selectPermittedDocs(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds
  );
  const snippet = permittedDocs[0]?.content?.slice(0, 180);
  const fallbackText = snippet
    ? `Chào bạn, cảm ơn bạn đã nhắn tin cho ${input.user.businessName}! ${snippet}... Bạn vui lòng để lại SĐT hoặc nhu cầu cụ thể để bên mình hỗ trợ ngay nhé.`
    : `Chào bạn, cảm ơn bạn đã liên hệ ${input.user.businessName}! Nhân sự trực 24/7 đã tiếp nhận tin nhắn của bạn. Bạn vui lòng để lại SĐT hoặc sản phẩm quan tâm để bên mình báo giá chi tiết ngay nhé.`;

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
    input.guardrails?.allowedDocIds
  );
  const guardrailBlock = buildGuardrailInstructions(input.guardrails);
  const systemPrompt = [
    `Bạn là Chuyên viên Marketing AI của "${input.user.businessName}".`,
    'Hãy viết 1 bài đăng Facebook Fanpage hấp dẫn bằng tiếng Việt dựa trên tài liệu doanh nghiệp bên dưới.',
    'Cấu trúc rõ ràng: 1 câu mở đầu thu hút, 3-4 gạch đầu dòng giá trị chính, 1 lời kêu gọi nhắn tin (CTA) và 3-4 hashtag phù hợp. Không dùng markdown ** phức tạp.',
    input.tone ? `Giọng điệu mong muốn: ${input.tone}.` : '',
    guardrailBlock,
    `\n=== TÀI LIỆU DOANH NGHIỆP ĐƯỢC CẤP QUYỀN ===\n${sopContext}`,
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = `Chủ đề bài viết cần đăng lên Fanpage: ${input.topic}`;

  const geminiText = await callGemini(systemPrompt, userPrompt);
  if (geminiText) {
    return {
      text: geminiText,
      tokensEstimated: Math.ceil((systemPrompt.length + geminiText.length) / 3),
      provider: 'gemini',
    };
  }

  const openaiText = await callOpenAI(systemPrompt, userPrompt);
  if (openaiText) {
    return {
      text: openaiText,
      tokensEstimated: Math.ceil((systemPrompt.length + openaiText.length) / 3),
      provider: 'openai',
    };
  }

  const permittedDocs = selectPermittedDocs(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds
  );
  const docHint =
    permittedDocs[0]?.content?.slice(0, 220) || 'Dịch vụ chuyên nghiệp, hỗ trợ tận tâm 24/7.';
  const fallbackPost = `${input.topic}\n\n${input.user.businessName} mang đến giải pháp tối ưu cho bạn:\n- ${docHint}\n- Tư vấn trực tiếp 24/7, phản hồi nhanh chóng.\n- Đặt lịch & báo giá minh bạch ngay qua tin nhắn.\n\nNhắn tin trực tiếp cho Fanpage ngay hôm nay để được hỗ trợ nhanh nhất!\n#${input.user.businessName.replace(/\s+/g, '')} #TuVan247`;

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
    input.guardrails?.allowedDocIds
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

  const geminiText = await callGemini(systemPrompt, userPrompt);
  if (geminiText) {
    return {
      text: geminiText,
      tokensEstimated: Math.ceil((systemPrompt.length + geminiText.length) / 3),
      provider: 'gemini',
    };
  }

  const openaiText = await callOpenAI(systemPrompt, userPrompt);
  if (openaiText) {
    return {
      text: openaiText,
      tokensEstimated: Math.ceil((systemPrompt.length + openaiText.length) / 3),
      provider: 'openai',
    };
  }

  const permittedDocs = selectPermittedDocs(
    input.user.knowledgeDocs,
    input.guardrails?.allowedDocIds
  );
  const docSummary =
    permittedDocs.length > 0
      ? `Đã tham chiếu ${permittedDocs.length} tài liệu SOP được cấp quyền (${permittedDocs.map((d) => d.title).slice(0, 3).join(', ')}).`
      : 'Chưa có tài liệu SOP nào được gắn cho tác vụ này.';
  const fallback = `[${input.agentTitle} · ${input.taskTitle}]\nKênh áp dụng: ${input.channelName}\n- Nội dung thực thi: ${input.taskPrompt}\n- Cơ sở dữ liệu: ${docSummary}\n- Trạng thái: Đã tổng hợp xong kết quả theo lịch hẹn.`;

  return {
    text: fallback,
    tokensEstimated: 200,
    provider: 'sop-fallback',
  };
}
