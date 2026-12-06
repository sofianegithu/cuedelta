"use client";
import { useEffect, useState } from "react";

/** Renders a timestamp in the viewer's own timezone (server pages run in UTC). */
export function LocalTime({ iso, mode = "date" }: { iso: string; mode?: "date" | "time" | "datetime" }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const d = new Date(iso);
    setText(mode === "time" ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
      : mode === "datetime" ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  }, [iso, mode]);
  return <span suppressHydrationWarning>{text}</span>;
}
