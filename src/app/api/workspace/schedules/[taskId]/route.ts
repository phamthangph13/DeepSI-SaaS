import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { deleteScheduledTask, updateScheduledTask } from '@/lib/cmsStore';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  try {
    const body = await request.json();
    const updated = await updateScheduledTask(auth.user.id, taskId, {
      title: typeof body.title === 'string' ? body.title.trim() : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt.trim() : undefined,
      taskType: typeof body.taskType === 'string' ? body.taskType : undefined,
      connectionId:
        typeof body.connectionId === 'string' ? body.connectionId.trim() || undefined : undefined,
      scheduleType: typeof body.scheduleType === 'string' ? body.scheduleType : undefined,
      timeOfDay: typeof body.timeOfDay === 'string' ? body.timeOfDay : undefined,
      daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek.map(Number) : undefined,
      runAtDate: typeof body.runAtDate === 'string' ? body.runAtDate : undefined,
      intervalHours:
        body.intervalHours !== undefined ? Number(body.intervalHours) : undefined,
      requireApproval:
        typeof body.requireApproval === 'boolean' ? body.requireApproval : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    });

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
