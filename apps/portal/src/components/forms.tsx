'use client';

import { useActionState, useState, useTransition, type ReactNode } from 'react';
import type { ActionState } from '@/app/actions';

/** A form posting to a server action, showing its result message. */
export function ActionForm({
  action,
  children,
  submit,
  className,
  resetOnSuccess,
}: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  children: ReactNode;
  submit: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className ?? 'stack'} key={resetOnSuccess && state.ok ? state.message : undefined}>
      {children}
      <div className="row">
        <button className="btn" disabled={pending}>{pending ? 'Working…' : submit}</button>
        {state.message ? <span className={state.ok ? 'note ok' : 'note err'}>{state.message}</span> : null}
      </div>
      {state.secret ? <SecretBox secret={state.secret} /> : null}
    </form>
  );
}

/** A single button calling a server action, e.g. "Check in". */
export function ActionButton({ action, label, tone, confirm }: { action: () => Promise<ActionState>; label: string; tone?: 'ghost' | 'danger'; confirm?: string }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <span className="inline">
      <button
        className={`btn small ${tone ?? ''}`}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => {
            const r = await action();
            setNote(r.message ? { ok: r.ok !== false, text: r.message } : r.ok === false ? { ok: false, text: 'Failed' } : null);
            setSecret(r.secret ?? null);
          });
        }}
      >
        {pending ? '…' : label}
      </button>
      {note ? <span className={note.ok ? 'note ok' : 'note err'}>{note.text}</span> : null}
      {secret ? <SecretBox secret={secret} /> : null}
    </span>
  );
}

/** Shows a just-made key or secret once, with a copy button. */
export function SecretBox({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="secret">
      <code>{secret}</code>
      <button
        type="button"
        className="btn small ghost"
        onClick={() => {
          void navigator.clipboard.writeText(secret).then(() => setCopied(true));
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
