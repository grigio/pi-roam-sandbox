#!/bin/sh
# Render Pi's config directory from .env and scripts/pi.json.
# Usage: scripts/render-config.sh [target-dir]
# The default target is ./data/host/home/.config/pi/server/default.
set -eu
umask 077

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
root=$(CDPATH='' cd -- "$here/.." && pwd -P)
data_dir=${PI_ROAM_DATA_DIR:-"$root/data"}
target=${1:-"$data_dir/host/home/.config/pi/server/default"}
env_file=${PI_ENV_FILE:-"$root/.env"}
config_src=${PI_CONFIG_SRC:-"$here"}

if [ -f "$env_file" ]; then
  set -a
  . "$env_file"
  set +a
fi

mkdir -p "$target"
chmod 700 "$target"

if [ -f "$config_src/pi.json" ]; then
  cp "$config_src/pi.json" "$target/pi.json"
  chmod 600 "$target/pi.json"
fi

base_url=${PI_LOCAL_BASE_URL:-}
model_id=${PI_LOCAL_MODEL:-}
if [ -z "$base_url" ] || [ -z "$model_id" ]; then
  echo "render-config: PI_LOCAL_BASE_URL or PI_LOCAL_MODEL is empty; not writing models.json" >&2
  exit 0
fi

while [ "${base_url%/}" != "$base_url" ]; do
  base_url=${base_url%/}
done

api=${PI_LOCAL_API:-openai-completions}
api_key=${PI_LOCAL_API_KEY:-local}
model_name=${PI_LOCAL_MODEL_NAME:-}
context_window=${PI_LOCAL_CONTEXT_WINDOW:-}
max_tokens=${PI_LOCAL_MAX_TOKENS:-}

positive_int() {
  case "$1" in
    ''|*[!0-9]*|0) return 1 ;;
    *) return 0 ;;
  esac
}

if [ -n "$context_window" ] && ! positive_int "$context_window"; then
  echo "render-config: PI_LOCAL_CONTEXT_WINDOW must be a positive integer" >&2
  exit 1
fi
if [ -n "$max_tokens" ] && ! positive_int "$max_tokens"; then
  echo "render-config: PI_LOCAL_MAX_TOKENS must be a positive integer" >&2
  exit 1
fi

api_json="$target/.models-api.$$"
tmp="$target/.models.json.$$"
trap 'rm -f "$tmp" "$api_json"' EXIT HUP INT TERM
printf '{"data":[]}\n' > "$api_json"

# Discover every model the endpoint serves so Pi's picker includes them all.
# PI_LOCAL_MODEL stays first and uses PI_LOCAL_CONTEXT_WINDOW / PI_LOCAL_MAX_TOKENS.
if [ "${PI_LOCAL_DISCOVER_MODELS:-1}" != "0" ] && command -v curl >/dev/null 2>&1; then
  if curl -fsS --max-time 5 \
      -H "Accept: application/json" \
      -H "Authorization: Bearer $api_key" \
      "$base_url/models" -o "$api_json" 2>/dev/null \
    && jq -e '.data | type == "array"' "$api_json" >/dev/null 2>&1; then
    :
  else
    printf '{"data":[]}\n' > "$api_json"
  fi
fi

jq -n \
  --arg baseUrl "$base_url" \
  --arg api "$api" \
  --arg apiKey "$api_key" \
  --arg defaultId "$model_id" \
  --arg defaultName "$model_name" \
  --arg defaultContextWindow "$context_window" \
  --arg defaultMaxTokens "$max_tokens" \
  --slurpfile apiJson "$api_json" '
    def positive:
      if type == "number" and . > 0 then .
      elif type == "string" then
        ((tonumber? // null) | if . != null and . > 0 then . else null end)
      else null end;

    def arg_value($name):
      (.status.args // []) as $a
      | [range(0; $a | length) | select($a[.] == $name) | $a[. + 1]] | first;

    def model_ctx($fallback):
      ((arg_value("--ctx-size")) | positive) as $preset
      | ((.context_length // null) | positive) as $native
      | if $preset != null and $native != null then ([$preset, $native] | min)
        elif $preset != null then $preset
        elif $native != null then $native
        else $fallback end;

    def model_input:
      ((.architecture.input_modalities // [])
        | map(select(. == "text" or . == "image"))) as $m
      | if ($m | index("image")) != null then ["text", "image"] else [] end;

    def make_model($id; $ctx; $maxOut; $input; $name):
      { id: $id }
      + (if $name != null and $name != "" then { name: $name } else {} end)
      + (if $ctx != null then { contextWindow: $ctx } else {} end)
      + (if $maxOut != null then { maxTokens: $maxOut } else {} end)
      + (if ($input | length) > 0 then { input: $input } else {} end);

    ($defaultContextWindow | positive) as $fallbackCtx
    | ($defaultMaxTokens | positive) as $fallbackMax
    | (($apiJson[0].data // [])
        | map(select(type == "object" and (.id | type == "string" and length > 0)))) as $apiModels
    | ($apiModels | map(select(.id == $defaultId)) | first) as $defaultApi
    | (if $defaultApi == null then [] else ($defaultApi | model_input) end) as $defaultInput
    | (if $fallbackCtx != null then $fallbackCtx
       elif $defaultApi != null then ($defaultApi | model_ctx(null))
       else null end) as $dCtx
    | (if $fallbackMax != null then $fallbackMax
       elif $dCtx != null then ([8192, ($dCtx / 2 | floor)] | min)
       else null end) as $dMax
    | ([ $apiModels[]
         | select(.id != $defaultId)
         | . as $m
         | ($m | model_ctx($fallbackCtx)) as $ctx
         | (if $fallbackMax != null then
              (if $ctx != null then ([$fallbackMax, ($ctx / 2 | floor)] | min) else $fallbackMax end)
            elif $ctx != null then
              ([8192, ($ctx / 2 | floor)] | min)
            else null end) as $maxOut
         | make_model($m.id; $ctx; $maxOut; ($m | model_input); null)
       ] | sort_by(.id | ascii_downcase)) as $others
    | make_model($defaultId; $dCtx; $dMax; $defaultInput; $defaultName) as $first
    | {
        providers: {
          local: {
            baseUrl: $baseUrl,
            api: $api,
            apiKey: $apiKey,
            models: ([$first] + $others)
          }
        }
      }
  ' > "$tmp"
chmod 600 "$tmp"
mv "$tmp" "$target/models.json"
count=$(jq '.providers.local.models | length' "$target/models.json")
echo "render-config: wrote $count model(s) to $target/models.json" >&2
rm -f "$api_json"
trap - EXIT HUP INT TERM
