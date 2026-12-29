import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { sanitizeUser, updateUser, type KnowledgeDoc } from '@/lib/saasStore';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB

const ALLOWED_EXT: Record<string, KnowledgeDoc['fileType']> = {
  pdf: 'pdf',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  csv: 'csv',
  json: 'json',
};

function extractReadablePdfText(buf: Buffer): string {
  // Lightweight safe extraction of literal text tokens inside uncompressed PDF streams
  const latin = buf.toString('latin1');
  const matches: string[] = [];
  const regex = /\(([^()\\]{3,160})\)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(latin)) !== null && matches.length < 180) {
    const cleaned = m[1].replace(/[^\x20-\x7E\u00C0-\u024F\u1E00-\u1EFF]/g, ' ').trim();
    if (cleaned.length >= 3 && /[a-zA-Z0-9]/.test(cleaned)) {
      matches.push(cleaned);
    }
  }
  const joined = matches.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length >= 20) {
    return joined.slice(0, 12000);
  }
  return '[Tài liệu PDF đã tải lên và lập chỉ mục sẵn sàng cho Nhân sự AI sử dụng.]';
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const customTitle = String(formData.get('title') || '').trim();
    const categoryRaw = String(formData.get('category') || 'sop-noi-quy');
    const activeFlag = String(formData.get('active') || 'true') !== 'false';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Vui lòng chọn tệp cần tải lên.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'Dung lượng tệp phải lớn hơn 0 và tối đa 5MB.' },
        { status: 400 }
      );
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const fileType = ALLOWED_EXT[ext];
    if (!fileType) {
      return NextResponse.json(
        { error: 'Chỉ hỗ trợ tệp định dạng .pdf, .md, .txt, .csv, .json.' },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    let extractedContent = '';

    if (fileType === 'pdf') {
      extractedContent = extractReadablePdfText(buffer);
    } else {
      extractedContent = buffer.toString('utf8').trim().slice(0, 20000);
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
      category,
      content: extractedContent,
      active: activeFlag,
      fileName: file.name,
      fileType,
      fileSizeBytes: file.size,
      updatedAt: new Date().toISOString(),
    };

    const updated = await updateUser(auth.user.id, (u) => ({
      ...u,
      knowledgeDocs: [newDoc, ...u.knowledgeDocs],
    }));

    return NextResponse.json({
      ok: true,
      doc: newDoc,
      user: updated ? sanitizeUser(updated) : null,
    });
  } catch {
    return NextResponse.json({ error: 'Không thể tải tệp lên kho tài liệu.' }, { status: 400 });
  }
}
