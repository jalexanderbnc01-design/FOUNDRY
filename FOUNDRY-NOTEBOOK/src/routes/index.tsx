import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/Workspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pages — Your workspace" },
      {
        name: "description",
        content: "Write notes and pages with a block editor and a tidy sidebar.",
      },
      { property: "og:title", content: "Pages — Your workspace" },
      {
        property: "og:description",
        content: "Write notes and pages with a block editor and a tidy sidebar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Workspace,
});
