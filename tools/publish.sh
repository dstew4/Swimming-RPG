#!/usr/bin/env bash
# Builds the compressed game into a checkout of dstew4/dstew4.github.io, which serves
# https://dstew4.github.io/Swimming-RPG/. The source in this repo stays private.
# Usage: tools/publish.sh /path/to/dstew4.github.io   then commit and push that repo.
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"; out="$1/Swimming-RPG"
[ -d "$1/.git" ] || { echo "$1 is not a git checkout" >&2; exit 1; }
rm -rf "$out"; mkdir -p "$out/vendor" "$out/fonts"
note='/*! Swimming RPG. Copyright (c) 2023-2026 David C. Stewart. All rights reserved. See LICENSE. */'
files=(); for f in sim career team body swimmer scene game; do files+=("$src/$f.js"); done
{ echo "$note"; npx --yes terser "${files[@]}" -c passes=2 -m --comments false; } > "$out/game.min.js"
{ echo "$note"; npx --yes clean-css-cli --inline none "$src/style.css"; } > "$out/style.css"
cp "$src"/vendor/* "$out/vendor/"; cp "$src"/fonts/* "$out/fonts/"; cp "$src/LICENSE" "$out/"
node -e '
const fs = require("fs"), [, src, out] = process.argv, re = /<script src="sim\.js">[\s\S]*?<script src="game\.js"><\/script>/;
let s = fs.readFileSync(src + "/index.html", "utf8");
if (!re.test(s)) throw new Error("script tags not found in index.html");
s = s.replace(re, "<script src=\"game.min.js\"></script>").replace("<title>", "<meta name=\"copyright\" content=\"Copyright (c) 2023-2026 David C. Stewart. All rights reserved.\">\n<link rel=\"icon\" href=\"data:,\">\n<title>");
fs.writeFileSync(out + "/index.html", s);' "$src" "$out"
