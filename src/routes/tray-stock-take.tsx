import { createFileRoute } from "@tanstack/react-router";
import { TotalStockTake } from "@/components/TotalStockTake";

export const Route = createFileRoute("/tray-stock-take")({
  head: () => ({ meta: [
    { title: "Tray Stock Take — Charlie's Gelato" },
    { name: "description", content: "Count total trays at Charlie's Gelato with one or more voice notes." },
    { property: "og:title", content: "Tray Stock Take — Charlie's Gelato" },
    { property: "og:description", content: "Count total trays with one or more voice notes." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: () => <TotalStockTake unit="tray" />,
});
