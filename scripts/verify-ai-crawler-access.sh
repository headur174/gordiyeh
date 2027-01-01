#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-https://gordiyeh.ir}"
REQUIRE_AI_ALLOWLIST="${REQUIRE_AI_ALLOWLIST:-false}"
REQUIRE_FEED_REDACTION="${REQUIRE_FEED_REDACTION:-false}"
export REQUIRE_FEED_REDACTION
TMP_DIR="$(mktemp -d)"
CHECK_AGENT="Mozilla/5.0 (compatible; GordiyehAIAccessCheck/1.0)"
trap 'rm -rf "$TMP_DIR"' EXIT
# Never spoof a provider User-Agent from a GitHub-hosted IP. Some WAFs correctly
# verify crawler source IPs as well as User-Agent. This probe checks external
# reachability and public response content; provider IP allowlists need real-source verification.

fetch_status() {
  local url="$1"
  local agent="$2"
  local output="$3"
  curl --silent --show-error --location --max-time 30 \
    --retry 4 --retry-delay 5 --retry-all-errors \
    --user-agent "$agent" --output "$output" --write-out '%{http_code}' "$url"
}

expect_http_200() {
  local url="$1"
  local agent="$2"
  local output="$3"
  local status
  status="$(fetch_status "$url" "$agent" "$output")"
  if [[ "$status" != "200" ]]; then
    echo "::error::${agent} received HTTP ${status} for ${url}"
    exit 1
  fi
}

echo "Checking robots.txt..."
expect_http_200 "$BASE_URL/robots.txt" "$CHECK_AGENT" "$TMP_DIR/robots.txt"
for rule in "User-agent: *" "Allow: /" "Disallow: /api" "Disallow: /admin" "Disallow: /cart" "Disallow: /checkout"; do
  grep -Fqx "$rule" "$TMP_DIR/robots.txt" || {
    echo "::error::robots.txt is missing expected safety rule: $rule"
    exit 1
  }
done

if [[ "$REQUIRE_AI_ALLOWLIST" == "true" ]]; then
  for rule in \
    "Allow: /api/v1/integrations/torob/feed" \
    "Allow: /api/v1/integrations/emalls/feed" \
    "Allow: /api/v1/podcast/rss.xml" \
    "Allow: /api/v1/podcast/public" \
    "Allow: /api/v1/podcast/public/"; do
    grep -Fqx "$rule" "$TMP_DIR/robots.txt" || {
      echo "::error::robots.txt is missing AI content exception: $rule"
      exit 1
    }
  done
fi

echo "Checking public AI discovery documents and storefront HTML..."
for item in "llms|/llms.txt" "llms-full|/llms-full.txt" "sitemap|/sitemap.xml" "homepage|/" "product|/product/massage-gun"; do
  name="${item%%|*}"
  path="${item#*|}"
  expect_http_200 "$BASE_URL$path" "$CHECK_AGENT" "$TMP_DIR/$name.body"
done
grep -qi "GORDIYEH" "$TMP_DIR/llms.body"
grep -qi "urlset" "$TMP_DIR/sitemap.body"
grep -qi "<title" "$TMP_DIR/homepage.body"
grep -qi "<title" "$TMP_DIR/product.body"

echo "Checking public product and podcast feeds..."
expect_http_200 "$BASE_URL/api/v1/integrations/torob/feed?page=1&limit=1" "$CHECK_AGENT" "$TMP_DIR/torob.json"
expect_http_200 "$BASE_URL/api/v1/integrations/emalls/feed?page=1&item_per_page=1" "$CHECK_AGENT" "$TMP_DIR/emalls.json"
expect_http_200 "$BASE_URL/api/v1/podcast/public" "$CHECK_AGENT" "$TMP_DIR/podcast.json"

node -e "const x=JSON.parse(require('node:fs').readFileSync(process.argv[1],'utf8')); if(typeof x.count!=='number'||!Array.isArray(x.products)||(process.env.REQUIRE_FEED_REDACTION==='true'&&Object.hasOwn(x,'excluded_summary'))) process.exit(1)" "$TMP_DIR/torob.json"
node -e "const x=JSON.parse(require('node:fs').readFileSync(process.argv[1],'utf8')); if(typeof x.total_items!=='number'||!Array.isArray(x.products)) process.exit(1)" "$TMP_DIR/emalls.json"
node -e "const x=JSON.parse(require('node:fs').readFileSync(process.argv[1],'utf8')); if(x.success!==true||!Array.isArray(x.episodes)) process.exit(1)" "$TMP_DIR/podcast.json"
echo "PASS public content feeds"

echo "Verifying private admin API is not anonymously readable..."
private_status="$(fetch_status "$BASE_URL/api/v1/admin/me" "$CHECK_AGENT" "$TMP_DIR/private.json")"
case "$private_status" in
  401|403) echo "PASS private admin API remains protected (HTTP $private_status)" ;;
  *) echo "::error::Admin API unexpectedly returned HTTP $private_status"; exit 1 ;;
esac
