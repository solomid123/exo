#!/bin/sh
# Cloudflare Pages build: publish only the website files (keeps large unused media out).
set -e
rm -rf dist
mkdir dist
cp -r *.html *.css *.js robots.txt sitemap.xml _headers _redirects assets dist/
node tools/build-html.mjs dist
python3 tests/check-site.py
node tools/vendor-etudes.mjs
node tests/verify-etudes-build.mjs
node tools/email-assets.mjs dist
# Versioned script URL so visitors never keep a stale copy of the form code in their cache.
V=$(printf %s "${CF_PAGES_COMMIT_SHA:-dev}" | cut -c1-8)
find dist -name '*.html' -exec sed -i -E "s#src=\"/?script\.js\"#src=\"/script.js?v=$V\"#g" {} +
