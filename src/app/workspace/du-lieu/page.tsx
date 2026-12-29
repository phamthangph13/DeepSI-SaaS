'use client';

import { useRef, useState, type FormEvent } from 'react';
import {
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Upload,
  FileText,
  Power,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ShieldCheck,
  Bot,
} from 'lucide-react';
import type { KnowledgeDoc } from '@/lib/saasStore';
import { AGENTS } from '@/data/agents';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';
import { DocumentAccessMatrix } from '@/components/workspace/DocumentAccessMatrix';

const CATEGORY_LABELS: Record<KnowledgeDoc['category'], string> = {
  'bang-gia': 'Bảng giá',
  'san-pham': 'Sản phẩm / Catalog',
  'sop-noi-quy': 'Kịch bản / SOP',
  'lich-ca': 'Lịch hẹn / Ca trực',
  khac: 'Khác',
};

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function WorkspaceKnowledgePage() {
  const { user, setUser } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<'knowledge' | 'agent-custom' | 'matrix'>('knowledge');
  const [inputMode, setInputMode] = useState<'upload' | 'manual'>('upload');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  // Shared form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeDoc['category']>('bang-gia');
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetAgentIds, setTargetAgentIds] = useState<string[]>(['AG-01']);

  const [saving, setSaving] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setError('');
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ''));
  };

  const toggleTargetAgent = (id: string) => {
    setTargetAgentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Vui lòng chọn tệp để tải lên.');
      return;
    }
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title.trim());
      formData.append('category', activeTab === 'agent-custom' ? 'sop-noi-quy' : category);
      formData.append('kind', activeTab === 'agent-custom' ? 'agent-custom' : 'knowledge');
      if (activeTab === 'agent-custom' && targetAgentIds.length > 0) {
        formData.append('targetAgentIds', targetAgentIds.join(','));
      }
      formData.append('active', 'true');

      const res = await fetch('/api/workspace/knowledge/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể tải tệp lên kho tài liệu.');
      } else if (data.user) {
        setUser(data.user);
        setTitle('');
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setNotice(
          data.ocrUsed
            ? `Đã đọc OCR (DeepSI-V1) & lưu "${data.doc?.title}" thành công!`
            : `Đã tải lên & kích hoạt "${data.doc?.title || selectedFile.name}" thành công!`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-doc',
          title,
          kind: activeTab === 'agent-custom' ? 'agent-custom' : 'knowledge',
          category: activeTab === 'agent-custom' ? 'sop-noi-quy' : category,
          targetAgentIds: activeTab === 'agent-custom' ? targetAgentIds : undefined,
          content,
          active: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu tài liệu.');
      } else if (data.user) {
        setUser(data.user);
        setTitle('');
        setContent('');
        setNotice(
          activeTab === 'agent-custom'
            ? 'Đã tạo hồ sơ Custom (.md) mới cho Nhân sự AI!'
            : 'Đã nạp và kích hoạt tài liệu nghiệp vụ mới.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (docId: string) => {
    setBusyDocId(docId);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-doc-active', docId }),
      });
      const data = await res.json();
      if (res.ok && data.user) setUser(data.user);
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (doc: KnowledgeDoc) => {
    if (!window.confirm(`Xóa "${doc.title}" khỏi kho tài liệu?`)) return;
    setBusyDocId(doc.id);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-doc', docId: doc.id }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setUser(data.user);
        setNotice(`Đã xóa "${doc.title}".`);
      }
    } finally {
      setBusyDocId(null);
    }
  };

  const knowledgeDocs = user.knowledgeDocs.filter((d) => d.kind !== 'agent-custom');
  const customDocs = user.knowledgeDocs.filter((d) => d.kind === 'agent-custom');

  const currentList = (activeTab === 'agent-custom' ? customDocs : knowledgeDocs).filter((d) => {
    const isAct = d.active !== false;
    if (statusFilter === 'active') return isAct;
    if (statusFilter === 'inactive') return !isAct;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#0284C7]">
            Kho tri thức &amp; Custom Nhân sự AI
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F172A] mt-0.5">
            Tài liệu SOP, Hồ sơ Custom (.md) &amp; Phân quyền
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            Nạp tài liệu nghiệp vụ (hỗ trợ OCR ảnh/PDF bằng DeepSI-V1), tạo nhiều file Custom{' '}
            <code>.md</code> cho từng nhân sự và phân quyền đọc/cấm xem theo từng kênh.
          </p>
        </div>

        {/* 3 Main Tabs */}
        <div className="inline-flex flex-wrap rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => {
              setActiveTab('knowledge');
              setNotice('');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              activeTab === 'knowledge'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Tài liệu SOP ({knowledgeDocs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('agent-custom');
              setNotice('');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              activeTab === 'agent-custom'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Custom Nhân sự (.md) ({customDocs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('matrix');
              setNotice('');
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              activeTab === 'matrix'
                ? 'bg-[#0284C7] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Ma trận Phân quyền
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#0369A1] flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#DC2626] flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* TAB 3: DOCUMENT ACCESS MATRIX */}
      {activeTab === 'matrix' ? (
        <DocumentAccessMatrix knowledgeDocs={user.knowledgeDocs} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Upload / Manual Form */}
          <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0F172A]">
                {activeTab === 'agent-custom'
                  ? 'Thêm Custom Nhân sự AI (.md)'
                  : 'Nạp Tài liệu Nghiệp vụ mới'}
              </h2>
              <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setInputMode('upload')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    inputMode === 'upload' ? 'bg-[#0284C7] text-white' : 'text-[#475569]'
                  }`}
                >
                  Tải file
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('manual')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    inputMode === 'manual' ? 'bg-[#0284C7] text-white' : 'text-[#475569]'
                  }`}
                >
                  Viết trực tiếp
                </button>
              </div>
            </div>

            {activeTab === 'agent-custom' && (
              <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 text-[11px] text-[#0369A1] space-y-1">
                <p className="font-bold flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  1 Nhân sự có thể dùng Bộ mặc định + NHIỀU file Custom .md
                </p>
                <p>
                  VD: <code>Giong-Dieu-Shop.md</code>, <code>Kich-Ban-Chot-Don-Si.md</code> — gắn
                  ngay trên từng Node ở Bước 3 Canvas!
                </p>
              </div>
            )}

            <form
              onSubmit={inputMode === 'upload' ? handleUploadSubmit : handleManualSubmit}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  {activeTab === 'agent-custom' ? 'Tên hồ sơ Custom (.md) *' : 'Tên tài liệu *'}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    activeTab === 'agent-custom'
                      ? 'VD: Kịch bản chốt đơn Spa cao cấp'
                      : 'VD: Bảng giá niêm yết 2026 / Chiết khấu VIP'
                  }
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                />
              </div>

              {activeTab === 'knowledge' ? (
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Phân loại
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeDoc['category'])}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Gợi ý áp dụng cho Nhân sự (có thể chọn nhiều)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {AGENTS.map((ag) => {
                      const on = targetAgentIds.includes(ag.id);
                      return (
                        <button
                          key={ag.id}
                          type="button"
                          onClick={() => toggleTargetAgent(ag.id)}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold border cursor-pointer ${
                            on
                              ? 'bg-[#0284C7] text-white border-[#0284C7]'
                              : 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]'
                          }`}
                        >
                          {ag.id} · {ag.title.split(' ').slice(0, 3).join(' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {inputMode === 'upload' ? (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={
                      activeTab === 'agent-custom'
                        ? '.md,.markdown,.txt'
                        : '.pdf,.md,.markdown,.txt,.csv,.json,.png,.jpg,.jpeg,.webp'
                    }
                    onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#475569] file:mr-3 file:rounded-lg file:border-0 file:bg-[#EFF6FF] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#0369A1] cursor-pointer"
                  />
                  <p className="text-[11px] text-[#64748B]">
                    {activeTab === 'agent-custom'
                      ? 'Hỗ trợ file .md / .txt (tối đa 8MB).'
                      : 'Hỗ trợ .pdf, .md, .txt, .csv, .json và Ảnh bảng giá .png/.jpg/.webp (tự OCR bằng DeepSI-V1).'}
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Nội dung {activeTab === 'agent-custom' ? 'Markdown (.md)' : 'tài liệu'} *
                  </label>
                  <textarea
                    rows={8}
                    required
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={
                      activeTab === 'agent-custom'
                        ? '# Vai trò & Giọng điệu\n- Xưng "em" gọi "anh/chị", trả lời ngắn gọn tối đa 3 câu.\n- Luôn hỏi số lượng trước khi báo chiết khấu...'
                        : 'Nhập bảng giá, chính sách đổi trả, câu hỏi thường gặp...'
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-mono leading-relaxed"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-semibold py-2.5 cursor-pointer"
              >
                {inputMode === 'upload' ? (
                  <Upload className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {saving
                  ? 'Đang xử lý & lập chỉ mục...'
                  : activeTab === 'agent-custom'
                    ? 'Lưu hồ sơ Custom (.md)'
                    : 'Lưu & Kích hoạt tài liệu'}
              </button>
            </form>
          </div>

          {/* Right: Document / Custom List */}
          <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F172A]">
                {activeTab === 'agent-custom'
                  ? `Hồ sơ Custom Nhân sự (.md) (${currentList.length})`
                  : `Danh sách Tài liệu Nghiệp vụ (${currentList.length})`}
              </span>
              <div className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5 text-[11px]">
                {(['all', 'active', 'inactive'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      statusFilter === st ? 'bg-[#0284C7] text-white' : 'text-[#64748B]'
                    }`}
                  >
                    {st === 'all' ? 'Tất cả' : st === 'active' ? 'Đang bật' : 'Tạm tắt'}
                  </button>
                ))}
              </div>
            </div>

            {currentList.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Chưa có mục nào trong danh sách này.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {currentList.map((doc) => {
                  const isAct = doc.active !== false;
                  const expanded = expandedDocId === doc.id;
                  return (
                    <div key={doc.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0F172A]">{doc.title}</span>
                            <span className="rounded bg-[#EFF6FF] border border-[#BAE6FD] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0369A1]">
                              {doc.kind === 'agent-custom'
                                ? 'CUSTOM .MD'
                                : CATEGORY_LABELS[doc.category] || doc.category}
                            </span>
                            {doc.fileType && (
                              <span className="font-mono text-[10px] uppercase text-[#64748B]">
                                {doc.fileType} {formatBytes(doc.fileSizeBytes)}
                              </span>
                            )}
                          </div>
                          {doc.targetAgentIds && doc.targetAgentIds.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {doc.targetAgentIds.map((aid) => (
                                <span
                                  key={aid}
                                  className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[10px] text-[#334155]"
                                >
                                  {aid}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyDocId === doc.id}
                            onClick={() => handleToggleActive(doc.id)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold border cursor-pointer ${
                              isAct
                                ? 'bg-[#EFF6FF] border-[#BAE6FD] text-[#0369A1]'
                                : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B]'
                            }`}
                          >
                            <Power className="h-3 w-3" />
                            {isAct ? 'Đang bật' : 'Đã tắt'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                            className="rounded-md border border-[#CBD5E1] bg-white p-1 text-[#475569] cursor-pointer"
                            title="Xem nội dung"
                          >
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyDocId === doc.id}
                            onClick={() => handleDelete(doc)}
                            className="rounded-md border border-[#FECACA] bg-white p-1 text-[#DC2626] cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <pre className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#334155] whitespace-pre-wrap font-mono max-h-60 overflow-y-auto">
                          {doc.content}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
