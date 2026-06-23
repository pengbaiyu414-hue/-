import type { NextConfig } from "next";

const isGithubPages = process.env.GITHUB_PAGES === "true";
const repoName = "-";

const nextConfig: NextConfig = isGithubPages
  ? {
      output: "export",
      trailingSlash: true,
      basePath: `/${repoName}`,
      assetPrefix: `/${repoName}/`,
    }
  : {};

export default nextConfig;
