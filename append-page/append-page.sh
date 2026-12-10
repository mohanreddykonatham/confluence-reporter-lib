#!/usr/bin/env bash
set -euo pipefail

base_url="${CONFLUENCE_BASE_URL%/}"
base_url="${base_url%/wiki}"

current="$(curl -sS -f \
  -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
  "${base_url}/wiki/rest/api/content/${PAGE_ID}?expand=body.storage,version")"

title="$(printf '%s' "$current" | jq -r '.title')"
version="$(printf '%s' "$current" | jq -r '.version.number')"
existing_html="$(printf '%s' "$current" | jq -r '.body.storage.value // ""')"

next_version=$((version + 1))
combined_html="${existing_html}${APPEND_HTML}"

payload="$(jq -n \
  --arg id "$PAGE_ID" \
  --arg title "$title" \
  --arg body "$combined_html" \
  --argjson ver "$next_version" \
  '{id: $id, type: "page", title: $title, version: {number: $ver}, body: {storage: {value: $body, representation: "storage"}}}')"

curl -sS -f -X PUT \
  -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$payload" \
  "${base_url}/wiki/rest/api/content/${PAGE_ID}" > /dev/null

echo "Appended to page ${PAGE_ID} (version ${next_version})"
