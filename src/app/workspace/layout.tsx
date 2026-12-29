import { Suspense, type ReactNode } from 'react';
import { connection } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { sanitizeUser } from '@/lib/saasStore';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';
import { WorkspaceShell } from '@/components/workspace/WorkspaceShell';

async function ProtectedWorkspaceLayout({ children }: { children: ReactNode }) {
  await connection();
  const user = await requireAuth(undefined, '/workspace');
  return (
    <WorkspaceProvider initialUser={sanitizeUser(user)}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </WorkspaceProvider>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#475569]">
          Đang tải không gian làm việc deepsi...
        </div>
      }
    >
      <ProtectedWorkspaceLayout>{children}</ProtectedWorkspaceLayout>
    </Suspense>
  );
}
