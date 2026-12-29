import { Suspense, type ReactNode } from 'react';
import { connection } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { ITSupportShell } from '@/components/portals/ITSupportShell';

async function ProtectedITLayout({ children }: { children: ReactNode }) {
  await connection();
  const user = await requireAuth(['it_support', 'admin'], '/it-support');
  return (
    <ITSupportShell actorEmail={user.email} actorRole={user.role}>
      {children}
    </ITSupportShell>
  );
}

export default function ITSupportLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#475569]">
          Đang tải IT Support Portal...
        </div>
      }
    >
      <ProtectedITLayout>{children}</ProtectedITLayout>
    </Suspense>
  );
}
