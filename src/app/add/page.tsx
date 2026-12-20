import AppShell from '@/components/AppShell';
import AddTransactionClient from '@/components/AddTransactionClient';
import { todayInShanghai } from '@/lib/dates';
import { openDb } from '@/lib/db';
import { requireUser } from '@/lib/server-auth';
import { getPublicAiSettings } from '@/lib/user-ai';

export const dynamic = 'force-dynamic';

export default async function AddPage() {
  const user = await requireUser();
  // 服务端直接给出当前大模型模式，避免首屏先闪一下「本地规则识别」
  const initialAiMode = getPublicAiSettings(openDb(), user.id).mode;
  return (
    <AppShell user={user}>
      <AddTransactionClient today={todayInShanghai()} initialAiMode={initialAiMode} />
    </AppShell>
  );
}
