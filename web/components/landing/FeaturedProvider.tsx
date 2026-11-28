"use client";
import { createContext, useContext, type ReactNode } from "react";
import { FEATURED_PROGRAM_ID } from "@/lib/config";
import { useProgram } from "@/lib/useProgram";

type Featured = ReturnType<typeof useProgram>;
const Ctx = createContext<Featured | undefined>(undefined);

/** One read of the featured programme for everything on the landing page that draws it, so the chain is asked once. */
export function FeaturedProvider({ children }: { children: ReactNode }) {
  const p = useProgram(FEATURED_PROGRAM_ID);
  return <Ctx.Provider value={p}>{children}</Ctx.Provider>;
}

export function useFeatured(): Featured {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFeatured must be used inside FeaturedProvider");
  return c;
}
