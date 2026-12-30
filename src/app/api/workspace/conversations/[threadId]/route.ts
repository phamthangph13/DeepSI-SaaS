import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  compactConversationThread,
  deleteConversationMemory,
  setThreadPauseById,
  updateThreadMemoryBudget,
} from '@/lib/conversationMemory';

export async function POST(
  request: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { threadId } = await context.params;
  if (!threadId) {
    return NextResponse.json({ error: 'Thiếu mã hội thoại.' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '');

  if (action === 'compact') {
    const res = await compactConversationThread(threadId, {
      userId: auth.user.id,
      force: true,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.reason || 'Không thể nén trí nhớ.' }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      compacted: res.compacted,
      summary: res.summary,
      message:
        res.compacted > 0
          ? `Đã nén gọn ${res.compacted} tin nhắn cũ vào bản tóm tắt mã hóa!`
          : res.reason || 'Hội thoại hiện đã gọn tối đa.',
    });
  }

  if (action === 'pause' || action === 'resume') {
    const ok = await setThreadPauseById({
      userId: auth.user.id,
      threadId,
      pause: action === 'pause',
      pauseHours: typeof body.pauseHours === 'number' ? body.pauseHours : 2,
      reason: action === 'pause' ? 'Chủ shop tạm dừng AI để trực tiếp xử lý' : undefined,
    });
    if (!ok) {
      return NextResponse.json({ error: 'Không tìm thấy hội thoại.' }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      message:
        action === 'pause'
          ? 'Đã tạm khóa AI 2 giờ trên hội thoại này để bạn trực tiếp trả lời.'
          : 'Đã bật lại AI cho hội thoại này!',
    });
  }

  if (action === 'set_budget') {
    const budget = Number(body.memoryBudgetTokens);
    const updated = await updateThreadMemoryBudget({
      userId: auth.user.id,
      threadId,
      memoryBudgetTokens: budget,
    });
    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy hội thoại.' }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      memoryBudgetTokens: updated,
      message: `Đã cập nhật ngân sách bộ nhớ lên ${Math.round(updated / 1000)}K token!`,
    });
  }

  return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { threadId } = await context.params;
  const deleted = await deleteConversationMemory(auth.user.id, threadId);
  if (!deleted) {
    return NextResponse.json({ error: 'Không tìm thấy hội thoại.' }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    message: 'Đã xóa vĩnh viễn toàn bộ tin nhắn và bản tóm tắt của khách này (Right to Erasure).',
  });
}
