import { createFileRoute } from "@tanstack/react-router";

import { SoftFreezerOrderScreen } from "@/components/SoftFreezerOrderScreen";

export const Route = createFileRoute("/tub-freezer")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Tub Freezer Order — Charlie's Gelato" },
      {
        name: "description",
        content:
          "Top up the tub freezers at Charlie's Gelato and log the tubs out of stock.",
      },
      { property: "og:title", content: "Tub Freezer Order — Charlie's Gelato" },
      {
        property: "og:description",
        content: "Top up the tub freezers and log the tubs out of stock.",
      },
    ],
  }),
  component: () => <SoftFreezerOrderScreen kind="tub" />,
});
