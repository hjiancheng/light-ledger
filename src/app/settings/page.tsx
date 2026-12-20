import AppShell from '@/components/AppShell';
import AiSettingsClient from '@/components/AiSettingsClient';
import { requireUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <AiSettingsClient />
    </AppShell>
  );
}
