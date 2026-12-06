import Link from "next/link";
import { Lock } from "lucide-react";

/** A download link on paid plans; on Free it is a visible locked button that points to the plan page. */
export function ExportLink({ href, locked, className, lockedClassName, children }: {
  href: string; locked: boolean; className: string; lockedClassName?: string; children: React.ReactNode;
}) {
  if (!locked) return <a href={href} className={className}>{children}</a>;
  return (
    <Link href="/app/credits" title="Included in Studio. Upgrade to download." aria-label="Locked: included in Studio"
      className={lockedClassName ?? "px-3 py-1.5 rounded-lg hairline text-faint opacity-70 hover:opacity-100 transition inline-flex items-center gap-1.5"}>
      <Lock size={12} aria-hidden />{children}
    </Link>
  );
}
