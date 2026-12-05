#!/bin/sh
# Cloudflare Pages build: publish only the website files (keeps large unused media out).
set -e
rm -rf dist
mkdir dist
cp -r *.html *.css *.js robots.txt sitemap.xml _headers _redirects assets dist/
node tools/build-html.mjs dist
node tools/vendor-etudes.mjs
node tests/verify-etudes-build.mjs
node --test tests/etudes.test.mjs
python3 tests/check-site.py
