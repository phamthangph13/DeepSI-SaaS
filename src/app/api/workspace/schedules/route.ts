import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { createScheduledTask, listScheduledTasks } from '@/lib/cmsStore';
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

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const sp = new URL(request.url).searchParams;
  const agentId = sp.get('agentId') || undefined;
  const connectionId = sp.get('connectionId') || undefined;

  const schedules = await listScheduledTasks({
    userId: auth.user.id,
    agentId,
    connectionId,
  });

  return NextResponse.json({ ok: true, schedules });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const scheduleType = VALID_FREQ.includes(body.scheduleType)
      ? (body.scheduleType as ScheduleFrequency)
      : 'daily';
    const taskType = VALID_TYPES.includes(body.taskType)
      ? (body.taskType as ScheduledTaskType)
      : 'custom';
    const timeOfDay =
      typeof body.timeOfDay === 'string' && /^\d{2}:\d{2}$/.test(body.timeOfDay)
        ? body.timeOfDay
        : '09:00';

    if (!agentId || title.length < 3 || prompt.length < 5) {
      return NextResponse.json(
        { error: 'Vui lòng nhập tên tác vụ (tối thiểu 3 ký tự) và hướng dẫn thực hiện.' },
        { status: 400 }
      );
    }

    if (scheduleType === 'once' && (!body.runAtDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.runAtDate))) {
      return NextResponse.json(
        { error: 'Vui lòng chọn ngày chạy cho tác vụ hẹn một lần.' },
        { status: 400 }
      );
    }

    const task = await createScheduledTask({
      userId: auth.user.id,
      agentId,
      connectionId:
        typeof body.connectionId === 'string' && body.connectionId.trim()
          ? body.connectionId.trim()
          : undefined,
      title,
      taskType,
      prompt,
      scheduleType,
      timeOfDay,
      daysOfWeek: Array.isArray(body.daysOfWeek)
        ? body.daysOfWeek.map(Number).filter((d: number) => d >= 0 && d <= 6)
        : undefined,
      runAtDate: typeof body.runAtDate === 'string' ? body.runAtDate : undefined,
      intervalHours:
        scheduleType === 'interval'
          ? Math.max(1, Math.min(24, Number(body.intervalHours) || 4))
          : undefined,
      requireApproval: Boolean(body.requireApproval),
      enabled: body.enabled !== false,
    });

    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Không thể tạo tác vụ hẹn giờ.' }, { status: 400 });
  }
}
