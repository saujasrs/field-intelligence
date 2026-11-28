import type { NextConfig } from "next";

const config: NextConfig = { poweredByHeader: false, agentRules: false, distDir: process.env.FIELD_NEXT_BUILD_DIR || ".next" };
export default config;

