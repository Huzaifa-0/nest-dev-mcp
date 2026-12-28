# 002: Skill ownership

Status: proposed

A `SKILL.md` must start with frontmatter, so the guidelines marker block does not fit. Generated skills end with a comment holding a SHA-256 of their content instead.

- Hash matches: the file is ours, so `update` may replace it, or remove it once its package is gone.
- Hash missing or different: the user wrote or edited it, so it is left alone with a warning.

Custom versions belong in `.ai/skills/<name>/SKILL.md`.
