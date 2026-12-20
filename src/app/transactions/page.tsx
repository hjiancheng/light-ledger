import AppShell from '@/components/AppShell';
import TransactionsClient from '@/components/TransactionsClient';
import { todayInShanghai } from '@/lib/dates';
import { requireUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function TransactionsPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <TransactionsClient today={todayInShanghai()} />
    </AppShell>
  );
}
