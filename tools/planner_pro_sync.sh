#!/bin/sh
# Planner Pro = the same page as Planner. Run after every edit of planner/index.html
cd "$(dirname "$0")/.." && cp planner/index.html planner/pro/index.html && echo "planner/pro synced"
