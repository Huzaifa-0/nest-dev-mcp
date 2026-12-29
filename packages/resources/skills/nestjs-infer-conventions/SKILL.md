---
name: nestjs-infer-conventions
description: Work out the unwritten conventions of an existing NestJS codebase and save the ones the user confirms as project rules in .ai/rules. Use when asked to infer, document or record team conventions, or when setting up project rules for the first time.
metadata:
  package: '@nestjs/core'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Inferring project conventions

The result is a short list of rules that would change how new code is written here. Never record a rule the user has not confirmed.

## 1. Read what is already decided

- `.ai/rules/index.md` and the rules it lists.
- `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, and the ESLint, Prettier and TypeScript settings.

Skip anything these already state or a tool already enforces.

## 2. Look at real code

Pick 3 to 5 files of each kind, from different feature modules. Prefer recently changed ones, which `git log --name-only -n 50` shows. For each kind, answer:

| Kind        | Questions                                                                         |
| ----------- | --------------------------------------------------------------------------------- |
| Modules     | One folder per feature? Where do shared providers live? What gets exported?       |
| Controllers | How are routes named and versioned? What is returned: entity, DTO or an envelope? |
| Validation  | class-validator or schemas? How are create and update types related?              |
| Services    | Direct ORM calls or repositories? Who owns transactions?                          |
| Errors      | HTTP exceptions in services, or domain errors mapped by a filter?                 |
| Access      | Global guard with a public marker, or a guard on each controller?                 |
| Tests       | Location, naming, mocks or a real database, factories or fixtures?                |

## 3. Keep only real conventions

- Keep a pattern that nearly all the files follow. Count them: "9 of 10 services" is evidence, "I saw it once" is not.
- If the code is split between two patterns, do not choose. Ask which one new code should follow.
- Drop general NestJS advice. A rule must be specific to this project.
- Old code can be consistent and still unwanted. That is why the user confirms.

## 4. Confirm, then record

Show a numbered list with, for each rule, the files it applies to, the rule in one sentence, and the evidence. Ask which to keep.

For each confirmed rule, call the `record_rule` tool of the nest-dev-mcp MCP server:

- `glob`: the narrowest pattern that fits, such as `src/**/*.service.ts`.
- `title`: short. Recording the same title again adds to that rule.
- `note`: what to do and why, with one short example from the codebase if it helps.

If the tool is not available, write `.ai/rules/<name>.md` in this form and run `npx nest-dev-mcp update` to refresh the index:

```md
---
paths:
  - src/**/*.service.ts
---

# Transactions

Services open transactions, repositories never do. ...
```
