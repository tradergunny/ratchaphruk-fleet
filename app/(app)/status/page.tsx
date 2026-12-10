import { redirect } from "next/navigation";

// สถานะรถ became the last card of the Manager's home on 2026-12-10 (founder's
// choice; DESIGN.md, The Manager's home). An old link or bookmark lands
// there; whoever has another home is sent on to it by the home itself.
export default function StatusPage() {
  redirect("/#cars");
}
