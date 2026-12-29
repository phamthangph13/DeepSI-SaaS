import { Suspense, type ReactNode } from 'react';
import { connection } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { AdminShell } from '@/components/portals/AdminShell';

async function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  await connection();
  const user = await requireAuth(['admin'], '/admin');
  return <AdminShell actorEmail={user.email}>{children}</AdminShell>;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#475569]">
          Đang tải Administrator Portal...
        </div>
      }
    >
      <ProtectedAdminLayout>{children}</ProtectedAdminLayout>
    </Suspense>
  );
}
