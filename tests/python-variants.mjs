import { resolvePlan } from '../src/catalog.mjs';

// Every current-catalog FastAPI shape that changes generated Python.
export function pythonVariants() {
  const plans = [];
  for (const mode of ['backend', 'fullstack'])
    for (const database of ['none', 'sqlite', 'postgres'])
      for (const orm of ['none', 'sqlalchemy'])
        for (const auth of ['none', 'bearer'])
          for (const structure of ['feature', 'layered'])
            for (const frontend of mode === 'backend' ? ['none'] : ['react', 'vue']) {
              try { plans.push(resolvePlan({ mode, backend: 'fastapi', frontend, database, orm, auth, structure })); } catch { /* invalid combination */ }
            }
  return plans;
}
