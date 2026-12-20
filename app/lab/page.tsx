import { readFileSync } from "node:fs";
import path from "node:path";
import LabBoard, { type LabSummary, type LabWidget } from "@/components/LabBoard";

export const dynamic = "force-dynamic";

function loadLabData(): { widgets: LabWidget[]; summary: LabSummary | null } {
  try {
    const file = path.join(process.cwd(), "data", "lab-board.json");
    const raw = readFileSync(file, "utf8");
    const parsed = JSON.parse(raw) as { widgets?: LabWidget[]; summary?: LabSummary } | LabWidget[];
    if (Array.isArray(parsed)) return { widgets: parsed, summary: null };
    return { widgets: parsed.widgets ?? [], summary: parsed.summary ?? null };
  } catch {
    return { widgets: [], summary: null };
  }
}

export default function LabPage() {
  const { widgets, summary } = loadLabData();
  return <LabBoard widgets={widgets} summary={summary} />;
}
