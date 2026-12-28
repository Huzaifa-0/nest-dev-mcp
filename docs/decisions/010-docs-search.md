# 010: Rules and docs search

Status: accepted

## Docs search

- **Keyword search (BM25), no embeddings.** It works offline, needs no API key or model download, and answers in milliseconds after the first call. It misses questions that share no words with the page. Add embeddings if real use shows that this matters.
- **One index per NestJS major**, built from fixed commits of [nestjs/docs.nestjs.com](https://github.com/nestjs/docs.nestjs.com). For 10 and 11 these are the last commits before the docs moved to the next major.
- **The version comes from `@nestjs/core`.** Packages with their own versions, such as `@nestjs/config`, are described as they were in the docs of that major.
- **The index files are committed** (2 MB, compressed), so builds need no network and give the same result everywhere. 10 and 11 should not change again.
- **Only the NestJS docs.** They already cover TypeORM, Prisma and Mongoose as used with NestJS. The docs of those projects are not included.
- **License:** the docs are MIT. Their notice ships next to the data.

Quality is tested with 40 questions, all written before the first run. 20 were used while tuning and 20 were not. Of each group, 19 find a right page in the first 5 results. The questions come from this project, not from users, so replace or extend them once there are real ones.

## Rules

- **One file per title.** Recording a title again adds the glob and the note. Nothing is removed, so an agent cannot erase what a person wrote.
- **A rule without `paths` applies to every file.** That is also how a file with invalid frontmatter is listed, with a warning, so no rule is lost without notice.
- **The index sits in a managed block**, so a team can add its own text around it.
- **`yaml` is a dependency of core.** People write these files, in every list style YAML has, and updates must keep their comments and other keys.
