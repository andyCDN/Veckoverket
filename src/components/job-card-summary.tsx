import { useMemo } from "react";
import { jobCardSummary } from "@/lib/job-review";

export function JobCardSummary({ text = "", summary = "" }: { text?: string; summary?: string }) {
  const info = useMemo(() => jobCardSummary(text, summary), [text, summary]);
  return (
    <div style={{ display: "grid", gap: ".55rem", lineHeight: 1.45 }}>
      <p style={{ margin: 0 }}><strong>Arbetsuppgifter</strong><br />
        {info.duties || "Se arbetsuppgifterna i originalannonsen."}
      </p>
      <p style={{ margin: 0 }}><strong>Kvalifikationer</strong><br />
        {info.qualifications || "Kontrollera kraven i originalannonsen."}
      </p>
      {info.merit && <p style={{ margin: 0 }}><strong>Meriterande</strong><br />{info.merit}</p>}
    </div>
  );
}
