import { createFileRoute } from "@tanstack/react-router";
import { TotalStockTake } from "@/components/TotalStockTake";

export const Route = createFileRoute("/tub-stock-take")({
  head: () => ({ meta: [
    { title: "Tub Stock Take — Charlie's Gelato" },
    { name: "description", content: "Count total tubs at Charlie's Gelato with one or more voice notes." },
    { property: "og:title", content: "Tub Stock Take — Charlie's Gelato" },
    { property: "og:description", content: "Count total tubs with one or more voice notes." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: () => <TotalStockTake unit="tub" />,
});
