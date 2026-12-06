import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center px-6 bg-[var(--bg)] text-[var(--text)]">
      <div className="text-center max-w-sm">
        <p className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">404</p>
        <h1 className="font-title text-3xl mb-2">We could not find that page</h1>
        <p className="text-sm text-dim mb-6">The link may be old, or you may not have access to it.</p>
        <Link href="/app" className="inline-block rounded-full bg-neutral-900 text-white text-sm font-medium px-5 h-9 leading-9">Back to your workspace</Link>
      </div>
    </main>
  );
}
