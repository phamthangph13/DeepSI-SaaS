import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { sanitizeUser, updateUser, type KnowledgeDoc } from '@/lib/saasStore';
import { extractTextViaDeepSIOcr } from '@/lib/aiEngine';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8MB

const ALLOWED_EXT: Record<string, KnowledgeDoc['fileType']> = {
  pdf: 'pdf',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  csv: 'csv',
  json: 'json',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
};

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

function extractReadablePdfText(buf: Buffer): string {
  const latin = buf.toString('latin1');
  const matches: string[] = [];
  const regex = /\(([^()\\]{3,160})\)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(latin)) !== null && matches.length < 220) {
    const cleaned = m[1].replace(/[^\x20-\x7E\u00C0-\u024F\u1E00-\u1EFF]/g, ' ').trim();
    if (cleaned.length >= 3 && /[a-zA-Z0-9]/.test(cleaned)) {
      matches.push(cleaned);
    }
  }
  const joined = matches.join(' ').replace(/\s+/g, ' ').trim();
  return joined.length >= 40 ? joined.slice(0, 15000) : '';
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const customTitle = String(formData.get('title') || '').trim();
    const categoryRaw = String(formData.get('category') || 'sop-noi-quy');
    const kindRaw = String(formData.get('kind') || 'knowledge');
    const kind: KnowledgeDoc['kind'] = kindRaw === 'agent-custom' ? 'agent-custom' : 'knowledge';
    const targetAgentsRaw = String(formData.get('targetAgentIds') || '').trim();
    const targetAgentIds = targetAgentsRaw
      ? targetAgentsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const activeFlag = String(formData.get('active') || 'true') !== 'false';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Vui lòng chọn tệp cần tải lên.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'Dung lượng tệp phải lớn hơn 0 và tối đa 8MB.' },
        { status: 400 }
      );
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const fileType = ALLOWED_EXT[ext];
    if (!fileType) {
      return NextResponse.json(
        { error: 'Hỗ trợ .md, .txt, .pdf, .csv, .json và ảnh bảng giá (.png, .jpg, .webp).' },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    let extractedContent = '';
    let ocrUsed = false;
    let ocrTokens = 0;

    if (fileType === 'image') {
      const mime = MIME_BY_EXT[ext] || 'image/png';
      const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
      const ocrRes = await extractTextViaDeepSIOcr({ dataUrl });
      if (ocrRes.ok && ocrRes.text) {
        extractedContent = ocrRes.text.slice(0, 20000);
        ocrUsed = true;
        ocrTokens = ocrRes.tokensUsed;
      } else {
        extractedContent = `[Hình ảnh tài liệu "${file.name}" đã tải lên. ${ocrRes.error || 'Chưa trích xuất được chữ từ ảnh.'}]`;
      }
    } else if (fileType === 'pdf') {
      extractedContent = extractReadablePdfText(buffer);
      if (!extractedContent) {
        const dataUrl = `data:application/pdf;base64,${buffer.toString('base64')}`;
        const ocrRes = await extractTextViaDeepSIOcr({ dataUrl });
        if (ocrRes.ok && ocrRes.text) {
          extractedContent = ocrRes.text.slice(0, 20000);
          ocrUsed = true;
          ocrTokens = ocrRes.tokensUsed;
        } else {
          extractedContent = `[Tài liệu PDF "${file.name}" đã tải lên và sẵn sàng cho Nhân sự AI.]`;
        }
      }
    } else {
      extractedContent = buffer.toString('utf8').trim().slice(0, 25000);
      if (!extractedContent) {
        return NextResponse.json({ error: 'Nội dung tệp đang trống.' }, { status: 400 });
      }
    }

    const validCategories: KnowledgeDoc['category'][] = [
      'bang-gia',
      'san-pham',
      'sop-noi-quy',
      'lich-ca',
      'khac',
    ];
    const category = validCategories.includes(categoryRaw as KnowledgeDoc['category'])
      ? (categoryRaw as KnowledgeDoc['category'])
      : 'sop-noi-quy';

    const title = customTitle || file.name.replace(/\.[^.]+$/, '');

    const newDoc: KnowledgeDoc = {
      id: `doc_${crypto.randomUUID().slice(0, 8)}`,
      title,
      kind,
      category,
      content: extractedContent,
      active: activeFlag,
      targetAgentIds,
      fileName: file.name,
      fileType,
      fileSizeBytes: file.size,
      updatedAt: new Date().toISOString(),
    };

    const updated = await updateUser(auth.user.id, (u) => ({
      ...u,
      tokensUsedThisMonth: u.tokensUsedThisMonth + ocrTokens,
      knowledgeDocs: [newDoc, ...u.knowledgeDocs],
    }));

    return NextResponse.json({
      ok: true,
      doc: newDoc,
      ocrUsed,
      user: updated ? sanitizeUser(updated) : null,
    });
  } catch {
    return NextResponse.json({ error: 'Không thể tải tệp lên kho tài liệu.' }, { status: 400 });
  }
}
