# nest-boost

Helps AI coding agents write better NestJS code. Works with Claude Code, Cursor, Codex, GitHub Copilot and Junie, on NestJS 10, 11 and 12.

```sh
npm install --save-dev @nest-boost/cli
npx nest-boost install
npx nest-boost doctor
```

Your agent gets:

- **Guidelines and skills** that match your installed versions.
- **An MCP server** that shows it your routes, modules, providers, event handlers, database schema and logs, and searches the NestJS docs for your version offline.
- **Project rules**: your team's conventions in `.ai/rules`, which the agent can record for you.

Your files stay yours: nest-boost writes only inside its own marked block, and keeps skills you edited. It is a development tool, so do not install it in production.

MIT licensed. The bundled NestJS documentation is © Kamil Myśliwiec, also MIT.
