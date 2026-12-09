import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, ChevronRight, History } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/report-menu")({
  head: () => ({
    meta: [
      { title: "Reports — Charlie's Gelato" },
      { name: "description", content: "Choose sales reports or past soft freezer, tub freezer and restaurant order reports for Charlie's Gelato." },
      { property: "og:title", content: "Reports — Charlie's Gelato" },
      { property: "og:description", content: "Sales, freezer and restaurant order reports for Charlie's Gelato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportMenu,
});

function ReportMenu() {
  return (
    <AppShell title="Reports">
      <div className="grid gap-3 sm:grid-cols-2">
        <Button asChild variant="outline" className="surface h-auto min-h-28 justify-start whitespace-normal p-4 text-left">
          <Link to="/reports">
            <BarChart3 className="mr-2 size-7!" />
            <span className="min-w-0 flex-1 font-display text-lg">Sales Reports</span>
            <ChevronRight />
          </Link>
        </Button>
        <Button asChild variant="outline" className="surface h-auto min-h-28 justify-start whitespace-normal p-4 text-left">
          <Link to="/freezer-orders">
            <History className="mr-2 size-7!" />
            <span className="min-w-0 flex-1 font-display text-lg">Freezer Order Reports</span>
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </AppShell>
  );
}