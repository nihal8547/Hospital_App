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
    </form>
  );
}

/** A single button calling a server action, e.g. "Check in". */
export function ActionButton({ action, label, tone }: { action: () => Promise<ActionState>; label: string; tone?: 'ghost' | 'danger' }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline">
      <button
        className={`btn small ${tone ?? ''}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await action();
            setError(r.ok === false ? (r.message ?? 'Failed') : null);
          })
        }
      >
        {pending ? '…' : label}
      </button>
      {error ? <span className="note err">{error}</span> : null}
    </span>
  );
}
