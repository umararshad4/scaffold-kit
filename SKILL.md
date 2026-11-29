---
name: scaffold-kit
description: Plan and generate a recipe project or safely evolve an existing Scaffold Kit repository.
---

Use the scaffold-kit executable from this package. Run list --json for the installed catalog.
Preview with scaffold-kit plan <dir> --preset <id> --json. Inspect stack, directory, files, install and start.
Use the same flags with create after approving the destination. Generation works offline.
For existing recipes, run diff --json and doctor --json. Preview add or upgrade with --json and inspect conflicts before applying.
The programmatic API exports resolvePlan(input) and render(plan). Both return data without writing files.

For an in-process plan, import the SDK from the installed npm package.

```js
import { resolvePlan, render } from '@king4red/create-scaffold-kit';

const plan = resolvePlan({ name: 'portal', mode: 'fullstack', frontend: 'vue', backend: 'fastapi' });
const files = render(plan);
console.log(plan.stack, Object.keys(files));
```

The keys in files are project-relative paths and their values are file contents. Use the CLI to apply a plan to a new directory, or to review and apply changes to an existing recipe.
