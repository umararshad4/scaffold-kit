# Release guide

Push a maintainer-created version tag such as `v1.2.3` to run the GitHub Release workflow. A prerelease tag such as `v1.2.3-rc.1` creates a prerelease. The workflow generates GitHub release notes.

List optional files in `.github/scaffold-release-assets.txt`, one relative path per line. Use asset filenames containing letters, numbers, underscores, dots or hyphens, beginning with a letter, number or underscore. The tagged checkout must contain each file. Use `{version}` for the tag without its leading v. The workflow attaches the files and a SHA-256 manifest. Download the assets together and run `sha256sum -c SHA256SUMS`. A rerun compares requested assets on an existing published release. Review an existing draft before retrying.

## Optional registry publication

To preview an additional publication workflow, run `scaffold-kit release . --publish npm`, `--publish pypi` or `--publish container`. Review the changes and repeat with `--apply`. Each workflow runs manually on a selected tag in the release environment. Configure an approval rule for that environment. For npm and PyPI, register the exact repository, workflow filename and environment as a trusted publisher. For GHCR, allow the repository to write packages. For npm publication, commit package-lock.json or npm-shrinkwrap.json for the frozen npm ci build. Commit build inputs and review the generated workflow before dispatching.
