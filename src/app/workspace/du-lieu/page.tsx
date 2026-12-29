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
} from 'lucide-react';
import type { KnowledgeDoc } from '@/lib/saasStore';
import { useWorkspace } from '@/components/workspace/WorkspaceProvider';

const CATEGORY_LABELS: Record<KnowledgeDoc['category'], string> = {
  'bang-gia': 'Bảng giá',
  'san-pham': 'Sản phẩm',
  'sop-noi-quy': 'Nội quy / SOP',
  'lich-ca': 'Lịch ca',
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

  const [mode, setMode] = useState<'upload' | 'manual'>('upload');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  // Shared fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeDoc['category']>('sop-noi-quy');
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [saving, setSaving] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setError('');
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Vui lòng chọn tệp (.pdf, .md, .txt, .csv, .json) để tải lên.');
      return;
    }
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title.trim());
      formData.append('category', category);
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
        setNotice(`Đã tải lên & kích hoạt "${data.doc?.title || selectedFile.name}" cho Nhân sự AI.`);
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
        body: JSON.stringify({ action: 'add-doc', title, category, content, active: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể lưu tài liệu.');
      } else if (data.user) {
        setUser(data.user);
        setTitle('');
        setContent('');
        setNotice('Đã nạp và kích hoạt tài liệu mới cho Nhân sự AI.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (docId: string) => {
    setBusyDocId(docId);
    setNotice('');
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-doc-active', docId }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setUser(data.user);
      }
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (doc: KnowledgeDoc) => {
    if (!window.confirm(`Xóa tài liệu "${doc.title}" khỏi kho dữ liệu AI?`)) return;
    setBusyDocId(doc.id);
    try {
      const res = await fetch('/api/workspace/state', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-doc', docId: doc.id }),
      });
      const data = await res.json();
      if (res.ok && data.user) setUser(data.user);
    } finally {
      setBusyDocId(null);
    }
  };

  const activeCount = user.knowledgeDocs.filter((d) => d.active !== false).length;
  const visibleDocs = user.knowledgeDocs.filter((d) => {
    const isActive = d.active !== false;
    if (statusFilter === 'active') return isActive;
    if (statusFilter === 'inactive') return !isActive;
    return true;
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Kho tài liệu &amp; Tri thức AI ({activeCount}/{user.knowledgeDocs.length} đang kích hoạt)
        </h2>
        <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
          Tải lên tệp <span className="font-mono text-[#0369A1]">.pdf, .md, .txt, .csv, .json</span>{' '}
          hoặc nhập văn bản trực tiếp. Bật/tắt <strong>Active</strong> để kiểm soát chính xác tài
          liệu nào Nhân sự AI được phép sử dụng.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Upload File / Manual Text Form */}
        <div className="lg:col-span-5 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="grid grid-cols-2 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                setError('');
              }}
              className={`py-3 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 ${
                mode === 'upload'
                  ? 'border-[#0284C7] bg-white text-[#0284C7]'
                  : 'border-transparent text-[#64748B]'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Tải tệp lên (PDF, MD, TXT)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError('');
              }}
              className={`py-3 flex items-center justify-center gap-1.5 cursor-pointer border-b-2 ${
                mode === 'manual'
                  ? 'border-[#0284C7] bg-white text-[#0284C7]'
                  : 'border-transparent text-[#64748B]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Nhập nội dung tay
            </button>
          </div>

          <form
            onSubmit={mode === 'upload' ? handleUploadSubmit : handleManualSubmit}
            className="p-5 space-y-4"
          >
            {notice && (
              <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center gap-2 text-xs text-[#0369A1]">
                <Check className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#991B1B]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'upload' && (
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Chọn hoặc kéo thả tệp tài liệu *
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handleFilePicked(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
                    dragActive
                      ? 'border-[#0284C7] bg-[#EFF6FF]'
                      : selectedFile
                        ? 'border-[#059669] bg-[#ECFDF5]'
                        : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#0284C7]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.md,.markdown,.txt,.csv,.json"
                    className="hidden"
                    onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                  />
                  <Upload className="h-6 w-6 text-[#0284C7] mx-auto mb-2" />
                  {selectedFile ? (
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-[#0F172A] break-all">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#047857]">
                        {formatBytes(selectedFile.size)} · Sẵn sàng tải lên
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#0F172A]">
                        Bấm để chọn tệp hoặc kéo thả vào đây
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Hỗ trợ: PDF, Markdown (.md), Text (.txt), CSV, JSON · Tối đa 5MB
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                Tên tài liệu {mode === 'upload' ? '(tự lấy theo tên file nếu để trống)' : '*'}
              </label>
              <input
                type="text"
                required={mode === 'manual'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Bảng giá dịch vụ quý 4 / Sổ tay nội quy SOP"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Phân loại</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as KnowledgeDoc['category'])}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'manual' && (
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Nội dung *</label>
                <textarea
                  rows={5}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Dán bảng giá, chính sách đổi trả, nội quy ca trực hoặc quy trình SOP..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold py-2.5 cursor-pointer"
            >
              {mode === 'upload' ? <Upload className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving
                ? 'Đang xử lý...'
                : mode === 'upload'
                  ? 'Tải tệp lên & Kích hoạt'
                  : 'Lưu vào kho tài liệu'}
            </button>
          </form>
        </div>

        {/* Right: Manage Active/Inactive Knowledge Docs */}
        <div className="lg:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Danh sách tài liệu ({visibleDocs.length})
            </h3>
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
              {(
                [
                  { id: 'all', label: `Tất cả (${user.knowledgeDocs.length})` },
                  { id: 'active', label: `Active (${activeCount})` },
                  {
                    id: 'inactive',
                    label: `Đã tắt (${user.knowledgeDocs.length - activeCount})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    statusFilter === t.id ? 'bg-[#EFF6FF] text-[#0284C7]' : 'text-[#64748B]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {visibleDocs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                Chưa có tài liệu nào trong nhóm này.
              </div>
            ) : (
              visibleDocs.map((doc) => {
                const isActive = doc.active !== false;
                const expanded = expandedDocId === doc.id;
                const badgeType = (doc.fileType || 'manual').toUpperCase();

                return (
                  <div
                    key={doc.id}
                    className={`p-4 sm:px-5 space-y-2.5 transition-colors ${
                      isActive ? 'bg-white' : 'bg-[#F8FAFC] opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0F172A] text-white">
                            {badgeType === 'MANUAL' ? 'TEXT' : badgeType}
                          </span>
                          <span className="text-sm font-semibold text-[#0F172A]">{doc.title}</span>
                          <span className="text-[10px] font-semibold bg-[#EFF6FF] text-[#0369A1] px-2 py-0.5 rounded border border-[#BAE6FD]">
                            {CATEGORY_LABELS[doc.category] ?? doc.category}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                          {doc.fileName && <span className="font-mono">{doc.fileName}</span>}
                          {doc.fileSizeBytes ? (
                            <span className="font-mono">· {formatBytes(doc.fileSizeBytes)}</span>
                          ) : null}
                          <span>· Cập nhật {new Date(doc.updatedAt).toLocaleDateString('vi-VN')}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyDocId === doc.id}
                          onClick={() => handleToggleActive(doc.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border cursor-pointer ${
                            isActive
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-[#0284C7]'
                          }`}
                          title={
                            isActive
                              ? 'Bấm để tạm tắt tài liệu này khỏi AI'
                              : 'Bấm để bật tài liệu này cho AI sử dụng'
                          }
                        >
                          <Power className="h-3 w-3" />
                          {isActive ? 'Đang Active' : 'Đã tắt'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                          className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0284C7] cursor-pointer"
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
                          aria-label="Xóa tài liệu"
                          className="p-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#DC2626] hover:border-[#FECACA] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p
                      className={`text-xs text-[#475569] leading-relaxed whitespace-pre-wrap ${
                        expanded ? '' : 'line-clamp-2'
                      }`}
                    >
                      {doc.content}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
