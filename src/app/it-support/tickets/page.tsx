'use client';

import { useEffect, useState } from 'react';
import { TicketHelpdeskBoard } from '@/components/shared/TicketHelpdeskBoard';

export default function ITSupportTicketsPage() {
  const [staffEmail, setStaffEmail] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/workspace/state');
      if (!active || !res.ok) return;
      const data = await res.json();
      if (data.user?.email) setStaffEmail(data.user.email);
    })();
    return () => {
      active = false;
    };
  }, []);

  return <TicketHelpdeskBoard mode="staff" currentUserEmail={staffEmail} />;
}
