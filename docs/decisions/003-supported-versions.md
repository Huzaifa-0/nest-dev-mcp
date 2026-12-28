# 003: Supported versions

Status: accepted

- NestJS 10, 11 and 12 are supported. The brief named 10 and 11; 12 was added after its release. Other majors get a warning and no built-in guidelines.
- The brief requires Node 20. The current majors of tsup, vitest and changesets need Node 22, so the repo stays on tsup 8, vitest 3 and changesets 2. The minimum is 20.12 because `@clack/prompts` requires it.
- TypeScript is pinned to 5.9: typescript-eslint does not support TypeScript 7.
