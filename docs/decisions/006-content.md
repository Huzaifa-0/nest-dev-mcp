# 006: Guidelines and skills

Status: accepted

- **No Handlebars.** Differences between versions live in separate files (`typeorm/v0.3.md`, `typeorm/v1.md`) chosen by `versionRange`. Add templating only when a file needs a condition that this cannot express.
- **Guidelines are short, skills are long.** Guidelines are always in the agent's context, so they hold only rules an agent gets wrong without them. A test limits their total size.
- **Version-specific facts come from official docs and changelogs**, not from memory.
- **Prisma 8 has no content.** Its CLI differs, and the NestJS docs still describe Prisma 7.

## Checking code samples

A code block that starts with `// src/...` is a complete file. Before M3 was committed, all of them were compiled against three dependency sets, and the main behaviours were run:

| NestJS | TypeORM | Mongoose | Prisma | config | jwt |
| ------ | ------- | -------- | ------ | ------ | --- |
| 10     | 0.3     | 8        | 6      | 3      | 10  |
| 11     | 1       | 9        | 7      | 4      | 11  |
| 12     | 1       | 9        | 7      | 12     | 12  |

This is not in CI: it installs three full stacks. Repeat it when a sample changes or a new major is added.
