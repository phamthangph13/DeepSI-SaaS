import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { deleteScheduledTask, updateScheduledTask } from '@/lib/cmsStore';
import type { ScheduleFrequency, ScheduledTaskType } from '@/lib/governance';

const VALID_FREQ: ScheduleFrequency[] = ['once', 'daily', 'weekly', 'interval'];
const VALID_TYPES: ScheduledTaskType[] = [
  'auto_post',
  'lead_followup',
  'inventory_check',
  'periodic_report',
  'debt_reminder',
  'custom',
];

export async function PATCH(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  try {
    const body = await request.json();
    const patch: Parameters<typeof updateScheduledTask>[2] = {};

    if (typeof body.title === 'string' && body.title.trim().length >= 3) {
      patch.title = body.title.trim().slice(0, 120);
    }
    if (typeof body.prompt === 'string' && body.prompt.trim().length >= 5) {
      patch.prompt = body.prompt.trim().slice(0, 2000);
    }
    if (VALID_TYPES.includes(body.taskType)) {
      patch.taskType = body.taskType as ScheduledTaskType;
    }
    if (typeof body.connectionId === 'string') {
      patch.connectionId = body.connectionId.trim() || undefined;
    }
    if (VALID_FREQ.includes(body.scheduleType)) {
      patch.scheduleType = body.scheduleType as ScheduleFrequency;
    }
    if (typeof body.timeOfDay === 'string' && /^\d{2}:\d{2}$/.test(body.timeOfDay)) {
      patch.timeOfDay = body.timeOfDay;
    }
    if (Array.isArray(body.daysOfWeek)) {
      patch.daysOfWeek = body.daysOfWeek
        .map(Number)
        .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6);
    }
    if (typeof body.runAtDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.runAtDate)) {
      patch.runAtDate = body.runAtDate;
    }
    if (body.intervalHours !== undefined) {
      const hrs = Number(body.intervalHours);
      if (Number.isFinite(hrs)) {
        patch.intervalHours = Math.max(1, Math.min(24, Math.round(hrs)));
      }
    }
    if (typeof body.requireApproval === 'boolean') {
      patch.requireApproval = body.requireApproval;
    }
    if (typeof body.enabled === 'boolean') {
      patch.enabled = body.enabled;
    }

    const updated = await updateScheduledTask(auth.user.id, taskId, patch);
    if (!updated) {
      return NextResponse.json({ error: 'Không tìm thấy tác vụ hẹn giờ.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, task: updated });
  } catch {
    return NextResponse.json({ error: 'Không thể cập nhật tác vụ hẹn giờ.' }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  const deleted = await deleteScheduledTask(auth.user.id, taskId);
  if (!deleted) {
    return NextResponse.json({ error: 'Không tìm thấy tác vụ hẹn giờ.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
