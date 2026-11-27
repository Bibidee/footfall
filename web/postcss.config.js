const path = require("path");
// The Next project lives in web/ but is launched from the repo root, so pin the Tailwind config path.
module.exports = { plugins: { tailwindcss: { config: path.join(__dirname, "tailwind.config.js") }, autoprefixer: {} } };
