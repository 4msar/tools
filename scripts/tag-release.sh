#!/bin/sh
# Creates a release tag from the package.json version and pushes it after confirmation.
# Usage: sh scripts/tag-release.sh [--desktop] [--remote <name>]
#   (default)   v<version>          triggers the web deploy workflow
#   --desktop   desktop-v<version>  triggers the desktop build workflow
set -eu

prefix="v"
remote="origin"
while [ $# -gt 0 ]; do
    case "$1" in
        --desktop) prefix="desktop-v" ;;
        --remote) remote="${2:?--remote needs a name}"; shift ;;
        -h|--help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

cd "$(git rev-parse --show-toplevel)"

ask() {
    printf "%s [y/N] " "$1"
    if ! read -r reply 2>/dev/null </dev/tty; then read -r reply || reply=""; fi
    case "$reply" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

version="$(node -p "require('./package.json').version")"
[ -n "$version" ] || { echo "No version found in package.json." >&2; exit 1; }
tag="${prefix}${version}"
head="$(git rev-parse HEAD)"
branch="$(git rev-parse --abbrev-ref HEAD)"

git remote get-url "$remote" >/dev/null 2>&1 || { echo "Remote '$remote' does not exist." >&2; exit 1; }

if [ -n "$(git status --porcelain)" ]; then
    echo "Working tree has uncommitted changes; they will not be part of $tag."
    ask "Continue anyway?" || exit 1
fi
[ "$branch" = "main" ] || { echo "You are on '$branch', not main."; ask "Tag this branch anyway?" || exit 1; }

if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    tagged="$(git rev-parse "$tag^{commit}")"
    if [ "$tagged" != "$head" ]; then
        echo "Tag $tag already exists on $(git rev-parse --short "$tagged"), not HEAD ($(git rev-parse --short HEAD))." >&2
        echo "Bump the version or delete the tag first: git tag -d $tag" >&2
        exit 1
    fi
    echo "Tag $tag already exists on HEAD; reusing it."
else
    git tag "$tag"
    echo "Created tag $tag on $(git rev-parse --short HEAD)."
fi

remote_ref="$(git ls-remote --tags "$remote" "refs/tags/$tag" | cut -f1)"
if [ -n "$remote_ref" ]; then
    if [ "$remote_ref" = "$head" ]; then echo "$tag is already on $remote. Nothing to push."; exit 0; fi
    echo "$tag already exists on $remote at a different commit; not overwriting it." >&2
    exit 1
fi

echo
echo "  Tag:     $tag"
echo "  Commit:  $(git log -1 --format='%h %s')"
echo "  Branch:  $branch"
echo "  Remote:  $remote ($(git remote get-url "$remote"))"
echo
if ! ask "Push $tag to $remote?"; then
    echo "Not pushed. The tag stays local. Push later: git push $remote $tag   Remove: git tag -d $tag"
    exit 0
fi

git push "$remote" "refs/tags/$tag"
echo "Pushed $tag to $remote."
