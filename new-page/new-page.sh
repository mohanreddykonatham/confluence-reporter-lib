#!/usr/bin/env bash
set -euo pipefail

base_url="${CONFLUENCE_BASE_URL%/}"
base_url="${base_url%/wiki}"

payload="$(jq -n \
  --arg title "$PAGE_TITLE" \
  --arg space "$CONFLUENCE_SPACE_KEY" \
  --arg body "$BODY_HTML" \
  '{type: "page", title: $title, space: {key: $space}, body: {storage: {value: $body, representation: "storage"}}}')"

response="$(curl -sS -f -X POST \
  -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$payload" \
  "${base_url}/wiki/rest/api/content")"

page_id="$(printf '%s' "$response" | jq -r '.id')"
if [[ -z "$page_id" || "$page_id" == "null" ]]; then
  echo "Failed to read page id from Confluence response" >&2
  exit 1
fi

echo "Created Confluence page ID: ${page_id}"
echo "page-id=${page_id}" >> "$GITHUB_OUTPUT"
