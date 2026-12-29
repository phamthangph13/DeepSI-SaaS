'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { BillingCycleId } from '@/data/pricing';
import type { PlanTier } from '@/lib/saasStore';

export type AuthModalMode = 'login' | 'register' | 'forgot';

export interface AuthModalOptions {
  mode?: AuthModalMode;
  plan?: PlanTier;
  cycle?: BillingCycleId;
  agentSlug?: string;
}

interface AuthModalContextValue {
  isOpen: boolean;
  mode: AuthModalMode;
  plan: PlanTier;
  cycle: BillingCycleId;
  agentSlug: string;
  isCheckoutOpen: boolean;
  openAuthModal: (options?: AuthModalOptions) => void;
  closeAuthModal: () => void;
  openCheckoutModal: (cycle?: BillingCycleId) => void;
  closeCheckoutModal: () => void;
  setMode: (mode: AuthModalMode) => void;
  setPlan: (plan: PlanTier) => void;
  setCycle: (cycle: BillingCycleId) => void;
}

const AuthModalContext = createContext<AuthModalContextValue | null>(null);

export function AuthModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [mode, setMode] = useState<AuthModalMode>('login');
  const [plan, setPlan] = useState<PlanTier>('free');
  const [cycle, setCycle] = useState<BillingCycleId>('6m');
  const [agentSlug, setAgentSlug] = useState('');

  const openAuthModal = (options?: AuthModalOptions) => {
    setIsCheckoutOpen(false);
    setMode(options?.mode ?? 'login');
    if (options?.plan) setPlan(options.plan);
    if (options?.cycle) setCycle(options.cycle);
    setAgentSlug(options?.agentSlug ?? '');
    setIsOpen(true);
  };

  const closeAuthModal = () => setIsOpen(false);

  const openCheckoutModal = (targetCycle?: BillingCycleId) => {
    setIsOpen(false);
    if (targetCycle) setCycle(targetCycle);
    setIsCheckoutOpen(true);
  };

  const closeCheckoutModal = () => setIsCheckoutOpen(false);

  return (
    <AuthModalContext.Provider
      value={{
        isOpen,
        mode,
        plan,
        cycle,
        agentSlug,
        isCheckoutOpen,
        openAuthModal,
        closeAuthModal,
        openCheckoutModal,
        closeCheckoutModal,
        setMode,
        setPlan,
        setCycle,
      }}
    >
      {children}
    </AuthModalContext.Provider>
  );
}

export function useAuthModal() {
  const ctx = useContext(AuthModalContext);
  if (!ctx) {
    throw new Error('useAuthModal must be used inside AuthModalProvider');
  }
  return ctx;
}
