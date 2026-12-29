import { NextResponse } from 'next/server';
import { listDueScheduledTasks } from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { executeScheduledTask } from '@/lib/scheduleRunner';

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const authHeader = request.headers.get('authorization');
  return authHeader === `Bearer ${secret}`;
}

async function runDueTasks(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const nowIso = new Date().toISOString();
  const dueTasks = await listDueScheduledTasks(nowIso);
  const results: Array<{ taskId: string; status: string }> = [];

  for (const task of dueTasks) {
    const user = await findUserById(task.userId);
    if (!user || user.status !== 'active') continue;
    try {
      const outcome = await executeScheduledTask(task, user);
      results.push({ taskId: task.id, status: outcome.status });
    } catch {
      results.push({ taskId: task.id, status: 'failed' });
    }
  }

  return NextResponse.json({
    ok: true,
    checkedAt: nowIso,
    processed: results.length,
    results,
  });
}

export async function GET(request: Request) {
  return runDueTasks(request);
}

export async function POST(request: Request) {
  return runDueTasks(request);
}
