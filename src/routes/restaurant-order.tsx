import { createFileRoute } from "@tanstack/react-router";
import { SoftFreezerOrderScreen } from "@/components/SoftFreezerOrderScreen";

export const Route = createFileRoute("/restaurant-order")({
  head: () => ({ meta: [
    { title: "Restaurant Order — Charlie's Gelato" },
    { name: "description", content: "Record walk-in restaurant purchases of gelato trays and tubs, with sales saved to the restaurant account." },
    { property: "og:title", content: "Restaurant Order — Charlie's Gelato" },
    { property: "og:description", content: "Collect trays and tubs for local restaurants and record sales by restaurant." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <SoftFreezerOrderScreen kind="restaurant" />,
});