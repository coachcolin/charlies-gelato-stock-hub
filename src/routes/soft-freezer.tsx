import { createFileRoute } from "@tanstack/react-router";

import { SoftFreezerOrderScreen } from "@/components/SoftFreezerOrderScreen";

export const Route = createFileRoute("/soft-freezer")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Soft Freezer Order — Charlie's Gelato" },
      {
        name: "description",
        content:
          "Top up the display cabinet freezers at Charlie's Gelato and log the trays out of stock.",
      },
      { property: "og:title", content: "Soft Freezer Order — Charlie's Gelato" },
      {
        property: "og:description",
        content: "Top up the display freezers and log the trays out of stock.",
      },
    ],
  }),
  component: () => <SoftFreezerOrderScreen kind="soft" />,
});
