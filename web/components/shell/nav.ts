import { CirclePlus, Compass, CodeXml, FileCheck2, FolderKanban, LayoutDashboard, ShieldCheck, SlidersHorizontal, Store, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; short: string; icon: LucideIcon; match: (path: string) => boolean };

/**
 * The application's navigation. Every item leads to a working page: nothing is listed that does not exist yet.
 * `short` is the label on a phone, where the items sit in a scrollable strip.
 */
export const APP_NAV: NavItem[] = [
  { href: "/app", label: "Overview", short: "Overview", icon: LayoutDashboard, match: (p) => p === "/app" },
  { href: "/app/programmes", label: "My programmes", short: "Mine", icon: FolderKanban, match: (p) => p.startsWith("/app/programmes") },
  { href: "/programmes", label: "Explore programmes", short: "Explore", icon: Compass, match: (p) => p === "/programmes" || /^\/program\/[^/]+$/.test(p) },
  { href: "/create", label: "Create programme", short: "Create", icon: CirclePlus, match: (p) => p.startsWith("/create") },
  { href: "/app/merchant", label: "Merchant workspace", short: "Merchant", icon: Store, match: (p) => p.startsWith("/app/merchant") || /^\/program\/[^/]+\/merchant/.test(p) },
  { href: "/app/reports", label: "Evidence and reports", short: "Evidence", icon: FileCheck2, match: (p) => p.startsWith("/app/reports") || /^\/program\/[^/]+\/report/.test(p) },
  { href: "/simulator", label: "Exposure simulator", short: "Simulator", icon: SlidersHorizontal, match: (p) => p.startsWith("/simulator") },
  { href: "/integrate", label: "Developer integration", short: "Developers", icon: CodeXml, match: (p) => p.startsWith("/integrate") },
  { href: "/security", label: "Security", short: "Security", icon: ShieldCheck, match: (p) => p.startsWith("/security") },
];

export type MarketingLink = { href: string; label: string };
export const MARKETING_NAV: MarketingLink[] = [
  { href: "/#product", label: "Product" },
  { href: "/#how", label: "How it works" },
  { href: "/programmes", label: "Explore programmes" },
  { href: "/integrate", label: "Developers" },
];
