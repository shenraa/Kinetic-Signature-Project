import { createFileRoute } from "@tanstack/react-router";

import { KineSignApp } from "@/components/kinesign/studio/App";

const description =
  "A warm, two-way bridge for everyday face-to-face communication between hearing people and Deaf signers in Brunei, at home, school, shops, on transit or out with friends, built on a small verified starter vocabulary.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "KineSign Studio" },
      { name: "description", content: description },
      { property: "og:title", content: "KineSign Studio" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <KineSignApp />;
}
