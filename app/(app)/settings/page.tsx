import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { AccountForm, CompanyForm, PipelineForm } from "@/components/SettingsForms";

export default async function SettingsPage() {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  const [settings, { data: me }, { data: team }] = await Promise.all([
    getSettings(sb),
    sb.from("users").select("*").eq("id", auth.user!.id).maybeSingle(),
    sb.from("users").select("email,full_name,role").order("created_at"),
  ]);
  const admin = me?.role === "admin";
  return (
    <>
      <div className="pageh"><h1>Settings</h1></div>
      <div className="grid2">
        <section className="card"><h2>Company details</h2><CompanyForm settings={settings} disabled={!admin} /></section>
        <section className="card"><h2>Pipeline stages</h2>
          <p className="sub" style={{ marginTop: -6 }}>Rename stages or change their colours. Lost and Unqualified are outcomes a lead can move to from any stage.</p>
          <PipelineForm pipeline={settings.pipeline} disabled={!admin} />
        </section>
        <section className="card"><h2>Your account</h2><AccountForm email={auth.user!.email ?? ""} name={me?.full_name ?? ""} phone={me?.phone ?? ""} /></section>
        <section className="card"><h2>Team</h2>
          <p className="sub" style={{ marginTop: -6 }}>Anyone who signs up gets access to your CRM. Turn off sign-ups in Supabase (Authentication → Providers → Email) once your team has joined.</p>
          <table><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>
            {(team ?? []).map((u) => <tr key={u.email}><td>{u.full_name || "—"}</td><td>{u.email}</td><td>{u.role}</td></tr>)}
          </tbody></table>
        </section>
      </div>
      {!admin && <p className="sub">Only an admin can change company and pipeline settings.</p>}
    </>
  );
}
