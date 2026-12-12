#!/usr/bin/env bash
set -euo pipefail

[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ && $GITHUB_REPOSITORY == chrisiiams/friedlwichteln ]]
sha=$1
gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs" \
  -f branch=main -f event=push -f head_sha="$sha" -F per_page=1 |
  jq -e --arg sha "$sha" --arg repo "$GITHUB_REPOSITORY" '
    .workflow_runs[0] | .event == "push" and .head_branch == "main" and
    .head_sha == $sha and .head_repository.full_name == $repo and
    .status == "completed" and .conclusion == "success"
  ' > /dev/null
gh api "repos/$GITHUB_REPOSITORY/compare/$sha...main" |
  jq -e --arg sha "$sha" '.merge_base_commit.sha == $sha' > /dev/null
