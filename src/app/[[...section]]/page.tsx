import { Suspense } from "react";
import { notFound } from "next/navigation";
import { WorkspaceShell } from "@/components/workspace";

const sections = ["voice", "crm", "intelligence", "research"];

export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) {
  const { section = [] } = await params;
  if (section.length > 1 || (section.length && !sections.includes(section[0]))) notFound();
  return <Suspense fallback={<main className="main-content">Loading workspace…</main>}><WorkspaceShell /></Suspense>;
}

