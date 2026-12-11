# ART scanner

Copy the `src/art/` folder from the standalone Skill Risk POC into this folder.
The tab imports `scanSkill` from `./scanSkill`:

    import { scanSkill } from '../art/scanSkill';

The scanner's own `import ... from '../types'` resolves to `skill-risk/types.ts`,
which is the POC's `types.ts` unchanged.
