#!/usr/bin/env bash
set -euo pipefail

base_url="${CONFLUENCE_BASE_URL%/}"
base_url="${base_url%/wiki}"

resolve_space_id() {
  local extra_query="${1:-}"
  local json
  json="$(curl -sS -f \
    -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
    --get --data-urlencode "keys=${CONFLUENCE_SPACE_KEY}" \
    "${base_url}/wiki/api/v2/spaces${extra_query}")"
  printf '%s' "$json" | jq -r '.results[0].id // empty'
}

if [[ "$CONFLUENCE_SPACE_KEY" =~ ^[0-9]+$ ]]; then
  space_id="$CONFLUENCE_SPACE_KEY"
else
  space_id="$(resolve_space_id || true)"
  if [[ -z "$space_id" ]]; then
    space_id="$(resolve_space_id '?type=personal' || true)"
  fi
  if [[ -z "$space_id" ]]; then
    spaces_json="$(curl -sS -f \
      -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
      "${base_url}/wiki/api/v2/spaces?limit=250" || echo '{}')"
    space_id="$(printf '%s' "$spaces_json" | jq -r --arg key "$CONFLUENCE_SPACE_KEY" '.results[]? | select((.key // "") == $key) | .id' | head -n 1)"
  fi
  if [[ -z "$space_id" ]]; then
    pages_json="$(curl -sS -f \
      -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
      "${base_url}/wiki/api/v2/pages?limit=1" || echo '{}')"
    space_id="$(printf '%s' "$pages_json" | jq -r '.results[0].spaceId // empty')"
  fi
fi

if [[ -z "$space_id" ]]; then
  echo "Could not resolve spaceId for key: ${CONFLUENCE_SPACE_KEY}" >&2
  exit 1
fi

payload="$(jq -n \
  --arg spaceId "$space_id" \
  --arg title "$PAGE_TITLE" \
  --arg body "$BODY_HTML" \
  '{spaceId: $spaceId, status: "current", title: $title, body: {representation: "storage", value: $body}}')"

response="$(curl -sS -f -X POST \
  -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$payload" \
  "${base_url}/wiki/api/v2/pages")"

page_id="$(printf '%s' "$response" | jq -r '.id // empty')"
if [[ -z "$page_id" ]]; then
  echo "Failed to read page id from Confluence response" >&2
  exit 1
fi

echo "Created Confluence page ID: ${page_id}"
echo "page-id=${page_id}" >> "$GITHUB_OUTPUT"
