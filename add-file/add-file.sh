#!/usr/bin/env bash
set -euo pipefail

if [[ ! -f "$FILE_PATH" ]]; then
  echo "File not found: ${FILE_PATH}" >&2
  exit 1
fi

base_url="${CONFLUENCE_BASE_URL%/}"
base_url="${base_url%/wiki}"

curl -sS -f -X POST \
  -u "${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}" \
  -H "X-Atlassian-Token: nocheck" \
  -F "file=@${FILE_PATH}" \
  "${base_url}/wiki/rest/api/content/${PAGE_ID}/child/attachment" > /dev/null

echo "Attached ${FILE_PATH} to page ${PAGE_ID}"
