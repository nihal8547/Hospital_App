import type { EmrConnectionDto } from '@hospital/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConnectionForm } from '@/components/connection-form';
import { ActionButton } from '@/components/forms';
import { staffApi } from '@/lib/api';
import { deleteConnection, saveConnection } from '../../../../actions';

export default async function EditConnectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = (await staffApi<EmrConnectionDto[]>('/staff/integrations/connections')).find((x) => x.id === id);
  if (!c) notFound();
  return (
    <>
      <Link href="/integrations">← Integrations</Link>
      <div className="head">
        <h1 className="fade">{c.name}</h1>
        <ActionButton label="Delete connection" tone="danger" confirm={`Delete ${c.name}? Imported data stays.`} action={deleteConnection.bind(null, c.id)} />
      </div>
      <div className="card">
        <ConnectionForm action={saveConnection.bind(null, c.id)} c={c} />
      </div>
    </>
  );
}
