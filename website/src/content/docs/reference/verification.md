---
title: Check your project
description: Verify your installed toolchain, generated files and release archive.
---

Run these commands from a generated project:

```sh
scaffold-kit doctor .
scaffold-kit diff .
```

**Doctor** checks the tools and dependencies needed by your recipe. **Diff** lists generated files that have changed or gone missing. Follow your generated README to build the project and run its tests.

The [stack composer](/#composer) renders the actual file plan. A successful preview confirms which files will be generated. A build or deployment exercises your own environment and provider settings.

Find release archives, checksums and version-specific checks in [GitHub Releases](https://github.com/umararshad4/scaffold-kit/releases).
