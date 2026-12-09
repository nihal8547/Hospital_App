import { LoginForm } from './login-form';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <main className="login">
      <div className="card stack">
        <h1 className="fade" style={{ color: 'var(--primary)' }}>Care</h1>
        <p className="muted fade" style={{ margin: 0 }}>Staff portal</p>
        {expired ? <p className="note err">Your session ended. Please sign in again.</p> : null}
        <LoginForm />
      </div>
    </main>
  );
}
