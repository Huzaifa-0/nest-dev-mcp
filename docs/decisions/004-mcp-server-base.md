# 004: What the MCP server is built on

Status: proposed, waiting for approval. No M2 code until then.

NestJS has an official module, `@nestjs/mcp` (docs: https://docs.nestjs.com/mcp/overview). It turns provider methods into tools with decorators and serves them over HTTP or stdio. It is made for exposing an application's own features to an assistant. nest-boost inspects an application from the outside.

## Options

**A. The MCP SDK directly (recommended).** `nest-boost mcp` is a small stdio server. It boots the user's compiled app with the user's own NestJS version and reads its structure.

**B. `@nestjs/mcp` inside the user's app.**

- It requires NestJS 12 (`@nestjs/core: ^12.0.0` peer), so 10 and 11 would be lost.
- The server only exists if the app boots. `last_error` matters most when it does not.
- The user has to import a dev tool into `AppModule`. By default the module also serves an HTTP endpoint at `/mcp`, so a mistake could expose introspection in production.
- By default it collects tools from every module, so ours would mix with the app's own.

**C. `@nestjs/mcp` in a separate nest-boost app that boots the user's app.** This avoids most of B's problems, but every project gets a second copy of NestJS 12, the Node minimum rises from 20.12 to 20.19, and two NestJS versions share one process. In return we get decorators and guards for about ten plain functions.

## Which SDK package

Use `@modelcontextprotocol/server` (v2) instead of the `@modelcontextprotocol/sdk` (v1) named in the brief. `@nestjs/mcp` builds on it too, and it has 3 direct dependencies where v1 has 17, including Express and Hono. M2 must confirm that it serves clients using the older 2025 handshake over stdio.

## Also agreed for M2

The server loads the app's compiled output, so users build before starting it.

## Revisit when

NestJS 10 and 11 support is dropped, or tools need guards or dependency injection of their own.
