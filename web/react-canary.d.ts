import "react";

// <ViewTransition> ships in the React build Next.js bundles when `experimental.viewTransition` is on,
// but @types/react does not declare it yet.
declare module "react" {
  interface ViewTransitionProps {
    children?: ReactNode;
    name?: string;
    default?: string;
    enter?: string;
    exit?: string;
    update?: string;
    share?: string;
  }
  export const unstable_ViewTransition: ExoticComponent<ViewTransitionProps>;
}
