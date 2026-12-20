import AppShell from '@/components/AppShell';
import AddTransactionClient from '@/components/AddTransactionClient';
import { todayInShanghai } from '@/lib/dates';
import { requireUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function AddPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <AddTransactionClient today={todayInShanghai()} />
    </AppShell>
  );
}
