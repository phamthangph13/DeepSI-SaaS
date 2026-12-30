import { NextResponse } from 'next/server';
import { listDueScheduledTasks } from '@/lib/cmsStore';
import { findUserById } from '@/lib/saasStore';
import { executeScheduledTask } from '@/lib/scheduleRunner';
import { runAg07IdleFollowups, runAg10CrmSync } from '@/lib/proactiveWorkers';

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

  const [ag07, ag10] = await Promise.all([
    runAg07IdleFollowups(10).catch(() => ({ checked: 0, sent: 0, skipped: 0 })),
    runAg10CrmSync(10).catch(() => ({ checked: 0, synced: 0 })),
  ]);

  return NextResponse.json({
    ok: true,
    checkedAt: nowIso,
    processed: results.length,
    results,
    proactive: { ag07, ag10 },
  });
}

export async function GET(request: Request) {
  return runDueTasks(request);
}

export async function POST(request: Request) {
  return runDueTasks(request);
}
