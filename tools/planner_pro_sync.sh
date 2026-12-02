#!/bin/sh
# Planner Pro = the same page as Planner. Run after every edit of planner/index.html
# /planner-pro/     — Pro for agents (login by code or ?k= link)
# /planner-pro/kw/  — owner's personal Pro (manifest start_url has ?k=, opens without code)
# /planner/pro/     — old address, only redirects to /planner-pro/
cd "$(dirname "$0")/.." && cp planner/index.html planner-pro/index.html && cp planner/index.html planner-pro/kw/index.html && echo "planner-pro synced"
