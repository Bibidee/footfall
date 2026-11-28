import type { ReactNode } from "react";
import { CheckoutShell } from "@/components/shell/CheckoutShell";

export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return <CheckoutShell>{children}</CheckoutShell>;
}
