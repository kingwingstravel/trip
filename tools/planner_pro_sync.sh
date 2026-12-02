#!/bin/sh
# Planner Pro = the same page as Planner. Run after every edit of planner/index.html
# /planner-pro/     — Pro for agents (login by code or ?k= link)
# /planner-pro/kw/  — owner's personal Pro (always opens without code)
# /planner/pro/     — old address, only redirects to /planner-pro/
cd "$(dirname "$0")/.." || exit 1
for d in planner-pro planner-pro/kw; do
  sed -e 's#<title>King Wings Planner</title>#<title>King Wings Planner Pro</title>#' \
      -e 's#content="KW Planner" id="appT"#content="Planner Pro" id="appT"#' planner/index.html > $d/index.html
done
echo "planner-pro synced"
