import { redirect } from "next/navigation";
import { DialerProvider } from "@/components/Dialer";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  const settings = await getSettings(sb);
  return (
    <div className="shell">
      <DialerProvider company={settings.company_name}>
        <main className="wrap main">{children}</main>
      </DialerProvider>
    </div>
  );
}
