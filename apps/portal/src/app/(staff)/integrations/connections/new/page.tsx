import Link from 'next/link';
import { ConnectionForm } from '@/components/connection-form';
import { saveConnection } from '../../../../actions';

export default function NewConnectionPage() {
  return (
    <>
      <Link href="/integrations">← Integrations</Link>
      <h1 className="fade">Connect an EMR</h1>
      <div className="card">
        <ConnectionForm action={saveConnection.bind(null, null)} />
      </div>
    </>
  );
}
