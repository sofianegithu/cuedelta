import Link from "next/link";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata = { title: "Waitlist - Owner", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Row = { id: string; email: string; agency: string; note: string; created_at: string };

export default async function WaitlistAdminPage() {
  const admin = getAdminSupabase();
  const { data } = await admin.from("waitlist").select("id, email, agency, note, created_at").order("created_at", { ascending: false }).limit(500);
  const rows = (data ?? []) as Row[];
  return (
    <main className="px-4 md:px-8 py-6 max-w-6xl mx-auto">
      <div className="flex items-baseline justify-between mb-6">
        <h1 className="font-num text-[11px] uppercase tracking-widest text-faint">Waitlist signups ({rows.length})</h1>
        <Link href="/admin" className="text-sm text-dim hover:text-[var(--text)]">Dashboard</Link>
      </div>
      <div className="panel overflow-hidden">
        <div className="grid gap-2 px-4 py-2.5 text-xs text-faint font-num uppercase tracking-wider" style={{ gridTemplateColumns: "minmax(10rem, 1.6fr) minmax(6rem, 1fr) minmax(8rem, 2fr) max-content" }}>
          <div>Email</div><div>Agency</div><div>Note</div><div className="text-right">Joined</div>
        </div>
        {rows.length === 0 && <p className="px-4 py-6 text-sm text-dim border-t border-[var(--border)]">No signups yet.</p>}
        {rows.map((r) => (
          <div key={r.id} className="grid gap-2 px-4 py-2.5 text-sm items-center border-t border-[var(--border)]" style={{ gridTemplateColumns: "minmax(10rem, 1.6fr) minmax(6rem, 1fr) minmax(8rem, 2fr) max-content" }}>
            <div className="truncate">{r.email}</div>
            <div className="truncate text-dim">{r.agency || "-"}</div>
            <div className="truncate text-dim">{r.note || "-"}</div>
            <div className="text-right font-num whitespace-nowrap text-dim">{new Date(r.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
