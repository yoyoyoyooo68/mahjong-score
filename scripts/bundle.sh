#!/bin/bash
# web-artifacts-builder と同じ手順（Parcel → html-inline）で、1つのHTMLに書き出す
set -e
cd "$(dirname "$0")/.."
rm -rf dist .parcel-cache
pnpm exec parcel build index.html --dist-dir dist --no-source-maps
mkdir -p docs
FONTS='<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700\&family=Shippori+Mincho+B1:wght@600;800\&display=swap" rel="stylesheet">'
pnpm exec html-inline -b dist dist/index.html | sed "s#<html lang=ja>#<html lang=ja>${FONTS}#" > docs/index.html
echo "docs/index.html ($(du -h docs/index.html | cut -f1))"
