# 014: Which skills to add

Status: accepted

Compared on 2026-12-29 with `nestjs-boost` 1.2.2 (45 skills, NestJS 12 only) and `@mgvdev/nest-boost` 0.4.0 (19 skills). Their text was read, not copied.

| Theirs is better at                                                                 | Ours is better at                                                   |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Breadth: GraphQL, CQRS, microservices, WebSockets, caching, health checks, upgrades | NestJS 10 and 11, and content chosen by installed version           |
| Depth on new first-party NestJS 12 packages                                         | Short: only what an agent gets wrong without it                     |
| A skill that writes new skills                                                      | Complete samples, compiled on every supported version               |
| MikroORM and Sequelize                                                              | Works with live data from the MCP tools, and an offline docs search |

Added in 0.2.0: Drizzle, BullMQ and Swagger, because they are common and agents mix up their versions or older packages, and `nestjs-debugging`, which only works because of our tools.

- **Not matching the full list.** `search_docs` covers every topic for the installed version, and the official skills cover NestJS 12.
- **Next candidates:** GraphQL, microservices, and upgrading from 10 to 11 to 12 with `search_docs` on both versions.
- The samples of the new skills were compiled on NestJS 10, 11 and 12 (Drizzle on 11 and 12, which `@nestjs/drizzle` supports).
