# 003: Supported versions

Status: proposed, needs an answer

- NestJS 12 is released, but the brief names 10 and 11. Built-in resources target `^10 || ^11`, and a Nest 12 project gets a warning and no guidelines.
- The brief requires Node 20. The current majors of tsup, vitest and changesets need Node 22, so the repo stays on tsup 8, vitest 3 and changesets 2. The minimum is 20.12 because `@clack/prompts` requires it.
- TypeScript is pinned to 5.9: typescript-eslint does not support TypeScript 7.
