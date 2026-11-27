import path from "node:path";
import { fileURLToPath } from "node:url";

// The Next project lives in web/ but is launched from the repo root; pin Tailwind's source scan to web/.
export default {
  plugins: { "@tailwindcss/postcss": { base: path.dirname(fileURLToPath(import.meta.url)) } },
};
