import type { Major } from '@nest-dev-mcp/docs-index';

/** A question as an agent or developer would ask it, and the pages that answer it. */
export type Question = [major: Major, question: string, ...pages: string[]];

/** Used while tuning the search. */
export const tuning: Question[] = [
  [10, 'how to make a provider request scoped', '/fundamentals/injection-scopes'],
  [10, 'load different .env files per environment', '/techniques/configuration'],
  [10, 'strip unknown properties from request body', '/techniques/validation'],
  [10, 'apply middleware to all routes except one', '/middleware'],
  [10, 'upload multiple files', '/techniques/file-upload'],
  [10, 'mock a provider in unit tests', '/fundamentals/testing'],
  [11, "Nest can't resolve dependencies of the X (?)", '/faq/common-errors'],
  [11, 'two modules import each other', '/fundamentals/circular-dependency'],
  [11, 'express 5 wildcard route syntax', '/migration-guide', '/controllers', '/middleware'],
  [11, 'register a guard globally with dependency injection', '/guards'],
  [11, 'cron job every 10 seconds', '/techniques/task-scheduling'],
  [11, 'close database connection on shutdown', '/fundamentals/lifecycle-events'],
  [11, 'bullmq processor concurrency', '/techniques/queues'],
  [
    11,
    'document an array response in swagger',
    '/openapi/types-and-parameters',
    '/openapi/operations',
  ],
  [12, 'validate body with zod schema', '/application/validation', '/pipes'],
  [12, 'upgrade from nest 11 to 12 breaking changes', '/migration-guide'],
  [12, 'typeorm forRootAsync with ConfigService', '/data/typeorm'],
  [
    12,
    'JWT refresh token rotation',
    '/security/authentication',
    '/tutorials/rest-api-jwt-authentication',
  ],
  [12, 'limit number of requests per minute per ip', '/security/rate-limiting'],
  [12, 'ClassSerializerInterceptor exclude password', '/application/serialization'],
];

/** Written at the same time, and first run after the tuning was done. */
export const heldOut: Question[] = [
  [10, 'catch every unhandled exception', '/exception-filters'],
  [10, 'websocket gateway namespace and port', '/websockets/gateways'],
  [
    10,
    'useFactory inject async provider',
    '/fundamentals/async-providers',
    '/fundamentals/custom-providers',
  ],
  [10, 'cache response of a GET endpoint', '/techniques/caching'],
  [
    10,
    'read custom metadata in a guard with Reflector',
    '/guards',
    '/fundamentals/execution-context',
  ],
  [10, 'api versioning through header', '/techniques/versioning'],
  [11, 'create a param decorator to get the current user', '/custom-decorators'],
  [11, 'run the app on fastify', '/techniques/performance'],
  [11, 'exclude a path from the global prefix', '/faq/global-prefix'],
  [11, 'access raw request body for webhook signature', '/faq/raw-body'],
  [11, 'health check for database', '/recipes/terminus'],
  [11, 'configurable module with forRoot and forFeature', '/fundamentals/dynamic-modules'],
  [11, 'transform the response before sending it', '/interceptors'],
  [11, 'kafka consumer group id', '/microservices/kafka'],
  [12, 'listen to an event with OnEvent', '/application/events'],
  [12, 'mongoose schema with subdocuments', '/data/mongodb'],
  [12, 'override guard in e2e test', '/fundamentals/testing'],
  [12, 'graphql subscription filter', '/graphql/subscriptions'],
  [12, 'prisma service setup', '/data/prisma'],
  [12, 'generate a new resource with the cli', '/recipes/crud-generator', '/cli/usages'],
];
