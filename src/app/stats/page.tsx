import AppShell from '@/components/AppShell';
import StatsClient from '@/components/StatsClient';
import { todayInShanghai } from '@/lib/dates';
import { requireUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function StatsPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <StatsClient initialMonth={todayInShanghai().slice(0, 7)} />
    </AppShell>
  );
}
