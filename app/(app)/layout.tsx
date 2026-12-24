import type { ReactNode } from 'react';
import { MeProvider } from '@/components/Me';
import { Shell } from '@/components/Shell';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <MeProvider><Shell>{children}</Shell></MeProvider>;
}
