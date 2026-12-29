'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Save, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import type { PolicyDoc } from '@/lib/cmsStore';

const POLICY_SLUGS: { slug: PolicyDoc['slug']; label: string }[] = [
  { slug: 'dieu-khoan', label: 'Điều khoản & Quyền riêng tư' },
  { slug: 'bao-mat', label: 'Bảo mật & Phân quyền' },
  { slug: 'fair-use', label: 'Chính sách Fair Use' },
];

export default function AdminPoliciesPage() {
  const [policies, setPolicies] = useState<PolicyDoc[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<PolicyDoc['slug']>('dieu-khoan');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const hydrateEditor = (list: PolicyDoc[], slug: PolicyDoc['slug']) => {
    const found = list.find((p) => p.slug === slug);
    setTitle(found?.title || '');
    setSubtitle(found?.subtitle || '');
    setContent(found?.content || '');
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/policies');
      if (!active) return;
      if (res.ok) {
        const data = await res.json();
        const list = (data.policies ?? []) as PolicyDoc[];
        setPolicies(list);
        hydrateEditor(list, 'dieu-khoan');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSelect = (slug: PolicyDoc['slug']) => {
    setSelectedSlug(slug);
    setNotice('');
    setError('');
    hydrateEditor(policies, slug);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/admin/policies', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: selectedSlug,
          title,
          subtitle,
          content,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thể cập nhật chính sách.');
      } else {
        setPolicies((prev) => {
          const exists = prev.some((p) => p.slug === selectedSlug);
          return exists
            ? prev.map((p) => (p.slug === selectedSlug ? data.policy : p))
            : [...prev, data.policy];
        });
        setNotice(`Đã lưu văn bản "${title}" và ghi nhận Audit Log.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const activeDoc = policies.find((p) => p.slug === selectedSlug);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-[#0F172A]">
          Quản lý Chính sách &amp; Điều khoản sử dụng
        </h2>
        <p className="text-sm text-[#475569] mt-0.5">
          Chỉnh sửa nội dung Điều khoản sử dụng, Chính sách bảo mật và Chính sách Fair Use Token
          không giới hạn (hiển thị tại bước đăng ký và footer).
        </p>
      </div>

      {/* Policy Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {POLICY_SLUGS.map((item) => (
          <button
            key={item.slug}
            type="button"
            onClick={() => handleSelect(item.slug)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
              selectedSlug === item.slug
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BAE6FD] bg-[#EFF6FF] p-3 flex items-center gap-2 text-xs text-[#0369A1]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 flex items-center gap-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div className="text-xs text-[#64748B] font-mono">
            Đường dẫn công khai: <span className="text-[#0284C7]">/chinh-sach/{selectedSlug}</span>
          </div>
          <Link
            href={`/chinh-sach/${selectedSlug}`}
            target="_blank"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:underline"
          >
            Mở trang công khai
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Tiêu đề văn bản *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Mô tả ngắn</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334155] mb-1">
            Nội dung chi tiết *
          </label>
          <textarea
            rows={12}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2.5 text-xs sm:text-sm leading-relaxed font-sans"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
          <span className="text-[11px] font-mono text-[#64748B]">
            {activeDoc?.updatedAt
              ? `Lưu lần cuối: ${new Date(activeDoc.updatedAt).toLocaleString('vi-VN')}`
              : ''}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Đang lưu...' : 'Lưu chính sách'}
          </button>
        </div>
      </form>
    </div>
  );
}
