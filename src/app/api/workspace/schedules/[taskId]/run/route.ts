import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { getScheduledTaskById } from '@/lib/cmsStore';
import { executeScheduledTask } from '@/lib/scheduleRunner';

export async function POST(
  _request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  const task = await getScheduledTaskById(auth.user.id, taskId);
  if (!task) {
    return NextResponse.json({ error: 'Không tìm thấy tác vụ hẹn giờ.' }, { status: 404 });
  }

  const result = await executeScheduledTask(task, auth.user);
  return NextResponse.json(result);
}
