import AppShell from '@/components/AppShell';
import AiSettingsClient from '@/components/AiSettingsClient';
import { openDb } from '@/lib/db';
import { requireUser } from '@/lib/server-auth';
import { getPublicAiSettings } from '@/lib/user-ai';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await requireUser();
  const initialSettings = getPublicAiSettings(openDb(), user.id);
  return (
    <AppShell user={user}>
      <AiSettingsClient initialSettings={initialSettings} />
    </AppShell>
  );
}
