import type { StaffMeDto, StaffRole } from '@hospital/shared';
import Link from 'next/link';
import { staffApi } from '@/lib/api';
import { logout } from '../actions';

const NAV: { href: string; label: string; roles?: StaffRole[] }[] = [
  { href: '/', label: 'Today’s schedule' },
  { href: '/results', label: 'Results', roles: ['DOCTOR', 'LAB', 'NURSE'] },
  { href: '/patients', label: 'Patients' },
  { href: '/refills', label: 'Refills', roles: ['DOCTOR'] },
  { href: '/doctors', label: 'Doctors & slots' },
  { href: '/integrations', label: 'Integrations', roles: [] },
  { href: '/emr', label: 'EMR import', roles: ['LAB'] },
];

export default async function StaffLayout({ children }: LayoutProps<'/'>) {
  const me = await staffApi<StaffMeDto>('/staff/auth/me');
  const nav = NAV.filter((n) => !n.roles || me.role === 'ADMIN' || n.roles.includes(me.role));
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Care · Staff</div>
        <nav className="nav">
          {nav.map((n) => (
            <Link key={n.href} href={n.href}>{n.label}</Link>
          ))}
        </nav>
        <div className="who">
          <div style={{ color: 'var(--text)', fontWeight: 600 }}>{me.name}</div>
          <div>{me.role.replace('_', ' ').toLowerCase()}</div>
          <form action={logout}>
            <button className="btn small ghost" style={{ marginTop: 8 }}>Sign out</button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
