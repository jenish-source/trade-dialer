"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { signOut } from "@/lib/actions";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "dash" },
  { href: "/leads", label: "Leads", icon: "users" },
  { href: "/pipeline", label: "Pipeline", icon: "board" },
  { href: "/integrations", label: "Integrations", icon: "plug" },
  { href: "/settings", label: "Settings", icon: "gear" },
];

export function Sidebar({ company, dialState }: { company: string; dialState?: string }) {
  const path = usePathname();
  return (
    <aside className="side">
      <div className="brand">
        <i><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.4"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg></i>
        <span>Trade Dialer</span>
      </div>
      <nav className="snav">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={path.startsWith(n.href) ? "on" : ""}>
            <Icon name={n.icon} /><span>{n.label}</span>
          </Link>
        ))}
      </nav>
      <div className="sample">
        <div style={{ marginBottom: 6 }}>{company}</div>
        {dialState && <div className="dial-state" style={{ padding: 0, marginBottom: 8 }}>{dialState}</div>}
        <form action={signOut}><button className="linkbtn" style={{ color: "var(--mute)" }}>Sign out</button></form>
      </div>
    </aside>
  );
}
