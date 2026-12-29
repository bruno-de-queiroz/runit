#!/usr/bin/env node
// Commits the version files to main through GitHub's API, so GitHub signs the commit (main only accepts verified signatures, and a
// commit made and pushed on the runner is unsigned). The checkout then moves to that commit, which is the one semantic-release tags.
// node scripts/commit-version.mjs 1.2.3        needs GITHUB_TOKEN and GITHUB_REPOSITORY, as in the release workflow
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isMain } from "../lib/is-main.mjs";
import { FILES } from "./set-version.mjs";

const QUERY = "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }";

export async function commitVersion(version, { env = process.env, git = (...a) => execFileSync("git", a, { encoding: "utf8" }), request = fetch, read = readFileSync } = {}) {
  if (!git("status", "--porcelain", "--", ...FILES).trim()) return; // already at this version
  const input = {
    branch: { repositoryNameWithOwner: env.GITHUB_REPOSITORY, branchName: "main" },
    expectedHeadOid: git("rev-parse", "HEAD").trim(), // refused if main moved: the newer run releases instead
    message: { headline: `chore: bump version to ${version} [skip ci]` },
    fileChanges: { additions: FILES.map((path) => ({ path, contents: read(path).toString("base64") })) },
  };
  const res = await request("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${env.GITHUB_TOKEN}` },
    body: JSON.stringify({ query: QUERY, variables: { input } }),
  });
  const body = await res.json();
  const oid = body.data?.createCommitOnBranch?.commit.oid;
  if (!oid) throw new Error(`GitHub did not create the version commit (HTTP ${res.status}): ${JSON.stringify(body.errors ?? body)}`);
  git("fetch", "origin", "main");
  git("reset", "--hard", oid);
}

if (isMain(import.meta.url)) {
  try { await commitVersion(process.argv[2]); } catch (e) { console.error(e.message); process.exit(1); }
}
