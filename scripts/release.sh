#!/bin/zsh
# Cuts a Burrow release (docs/releasing.md, ADR 0006): one version in package.json, Cargo.toml, the plugin
# manifest and the marketplace; the changelog's Unreleased entry becomes the release; commit and tag. Never pushes.
set -euo pipefail

bump=${1:-}
if [[ $bump != major && $bump != minor && $bump != patch ]]; then
  echo "usage: scripts/release.sh major|minor|patch" >&2
  exit 2
fi

cd "${0:A:h}/.."

if [[ -n $(git status --porcelain) ]]; then
  echo "release: the working tree has uncommitted changes" >&2
  exit 1
fi

next=$(BUMP=$bump bun -e '
  const { readFileSync, writeFileSync } = require("node:fs");
  const bump = process.env.BUMP;
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  let [major, minor, patch] = pkg.version.split(".").map(Number);
  if (bump === "major") [major, minor, patch] = [major + 1, 0, 0];
  else if (bump === "minor") [minor, patch] = [minor + 1, 0];
  else patch += 1;
  const next = `${major}.${minor}.${patch}`;

  const log = readFileSync("CHANGELOG.md", "utf8");
  const unreleased = log.match(/^## Unreleased\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  if (!unreleased || !unreleased[1].replace(/### (Behavior changes|Migration)|None yet[^\n]*/g, "").trim()) {
    console.error("release: CHANGELOG.md has nothing under Unreleased");
    process.exit(1);
  }
  const date = new Date().toISOString().slice(0, 10);
  const closed = `## ${next} (${date})\n${unreleased[1].replace(/^None yet\.$/gm, "None.")}`;
  const fresh = "## Unreleased\n\n### Behavior changes\n\nNone yet.\n\n### Migration\n\nNone yet.\n\n";
  writeFileSync("CHANGELOG.md", log.replace(unreleased[0], () => fresh + closed));

  pkg.version = next;
  writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
  for (const file of ["plugin/.claude-plugin/plugin.json"]) {
    const json = JSON.parse(readFileSync(file, "utf8"));
    json.version = next;
    writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
  }
  const market = JSON.parse(readFileSync(".claude-plugin/marketplace.json", "utf8"));
  for (const plugin of market.plugins) plugin.version = next;
  writeFileSync(".claude-plugin/marketplace.json", JSON.stringify(market, null, 2) + "\n");
  const cargo = readFileSync("Cargo.toml", "utf8");
  writeFileSync("Cargo.toml", cargo.replace(/(\[workspace\.package\]\nversion = ")[^"]+"/, `$1${next}"`));
  console.log(next);
')

PATH="/opt/homebrew/opt/rustup/bin:$PATH" cargo metadata --format-version 1 >/dev/null

git add package.json Cargo.toml Cargo.lock CHANGELOG.md plugin/.claude-plugin/plugin.json .claude-plugin/marketplace.json
git commit -m "Release $next"
git tag "v$next"
echo "Released $next (tag v$next). Push the commit and the tag when ready."
