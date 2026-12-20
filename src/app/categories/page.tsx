import AppShell from '@/components/AppShell';
import CategoriesClient from '@/components/CategoriesClient';
import { requireUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <CategoriesClient />
    </AppShell>
  );
}
