# 011: The official NestJS skills

Status: accepted

NestJS publishes [its own skills](https://github.com/nestjs/agent-skills), written for NestJS 12. Compared on 2026-12-29 (`@nestjs/skills` 0.1.4):

| Topic                                             | Decision                                                  |
| ------------------------------------------------- | --------------------------------------------------------- |
| `@nestjs/authentication`, `@nestjs/authorization` | Ours removed. The official one is deeper                  |
| Schema validation                                 | Ours removed. NestJS 12 only, and covered there           |
| Testing                                           | Ours kept for 10 and 11, renamed to `nestjs-testing-jest` |
| Prisma, Mongoose, `@nestjs/jwt`, `@nestjs/config` | Kept. Official coverage is a line or two                  |
| TypeORM                                           | Kept. Covers 0.3, migrations and injection errors         |
| class-validator, guards                           | Kept. Needed on 10 and 11                                 |

- No skill of ours may share a name with an official one, because both install into the same folders.
- `install` points NestJS 12 projects to the official skills. It does not install them, since that downloads another package.
- `nest new` writes a `CLAUDE.md` that only imports `AGENTS.md`. The guidelines then go into `AGENTS.md` only, so they are not loaded twice.
