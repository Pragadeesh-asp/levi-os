import type { MetadataRoute } from "next";

/** Makes LEVI Leveling installable on Windows, macOS, Linux, Android, iOS and iPadOS. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "LEVI Leveling",
    short_name: "Leveling",
    description: "Quests, missions, habits and levels from real records.",
    // The id stays as first installed, so existing installs keep working.
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["productivity", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Quick add", url: "/dashboard?add=1" },
      { name: "Missions", url: "/missions" },
      { name: "Habits", url: "/habits" },
      { name: "Money", url: "/money" },
    ],
  };
}
