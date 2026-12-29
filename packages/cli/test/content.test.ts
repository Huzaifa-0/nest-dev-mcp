import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Resource, selectGuidelines, selectSkills } from '@nest-dev-mcp/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const resources = fileURLToPath(new URL('../../resources', import.meta.url));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-content-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function select(dependencies: Record<string, string>) {
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies }));
  const guidelines = selectGuidelines(root, resources);
  const skills = selectSkills(root, resources);
  const ids = (list: Resource[]) => list.map((r) => r.id.replace(/\.md$/, ''));
  return { guidelines, skills, ids: { guidelines: ids(guidelines), skills: ids(skills) } };
}

/** Skills every NestJS project gets. */
const always = [
  'nestjs-debugging',
  'nestjs-guards',
  'nestjs-infer-conventions',
  'nestjs-request-pipeline',
  'nestjs-security',
  'nestjs-upgrading',
];

const nest = (major: number) => ({
  '@nestjs/common': `^${major}.0.0`,
  '@nestjs/core': `^${major}.0.0`,
  '@nestjs/testing': `^${major}.0.0`,
});

describe('each project gets only what matches its dependencies', () => {
  it.each([
    ['Nest 10 only', nest(10), ['nestjs/core'], [...always, 'nestjs-testing-jest'].sort()],
    [
      'an older stack',
      {
        ...nest(10),
        '@nestjs/config': '^3.0.0',
        '@nestjs/jwt': '^10.0.0',
        '@prisma/client': '^6.0.0',
        'class-validator': '^0.14.0',
      },
      [
        'nestjs/core',
        'prisma/core',
        'prisma/v6',
        'config/core',
        'config/v3',
        'validation/class-validator',
        'auth/jwt',
      ],
      [
        ...always,
        'nestjs-config',
        'nestjs-jwt-auth',
        'nestjs-prisma-6',
        'nestjs-testing-jest',
        'nestjs-validation',
      ].sort(),
    ],
    [
      'Nest 11 with TypeORM 0.3',
      { ...nest(11), '@nestjs/typeorm': '^11.0.0', typeorm: '^0.3.20' },
      ['nestjs/core', 'nestjs/v11', 'typeorm/core', 'typeorm/v0.3'],
      [...always, 'nestjs-testing-jest', 'nestjs-typeorm'].sort(),
    ],
    [
      'Nest 11 with Mongoose 8',
      { ...nest(11), '@nestjs/mongoose': '^11.0.0', mongoose: '^8.0.0' },
      ['nestjs/core', 'nestjs/v11', 'mongoose/core'],
      [...always, 'nestjs-mongoose', 'nestjs-testing-jest'].sort(),
    ],
    [
      'Nest 11 with Drizzle, queues and Swagger',
      {
        ...nest(11),
        '@nestjs/bullmq': '^11.0.0',
        '@nestjs/swagger': '^11.0.0',
        'drizzle-orm': '1.0.0-rc.6',
      },
      ['nestjs/core', 'nestjs/v11', 'drizzle/core', 'bullmq/core', 'swagger/core'],
      [
        ...always,
        'nestjs-bullmq',
        'nestjs-drizzle',
        'nestjs-swagger',
        'nestjs-testing-jest',
      ].sort(),
    ],
    [
      'Nest 11 with GraphQL, messages, sockets and jobs',
      {
        ...nest(11),
        '@nestjs/cache-manager': '^3.0.0',
        '@nestjs/event-emitter': '^3.0.0',
        '@nestjs/graphql': '^13.0.0',
        '@nestjs/microservices': '^11.0.0',
        '@nestjs/schedule': '^6.0.0',
        '@nestjs/terminus': '^11.0.0',
        '@nestjs/websockets': '^11.0.0',
      },
      ['nestjs/core', 'nestjs/v11'],
      [
        ...always,
        'nestjs-caching',
        'nestjs-events',
        'nestjs-graphql',
        'nestjs-health-checks',
        'nestjs-microservices',
        'nestjs-scheduling',
        'nestjs-testing-jest',
        'nestjs-websockets',
      ].sort(),
    ],
    [
      'versions the caching and health skills do not cover',
      { ...nest(10), '@nestjs/cache-manager': '^2.0.0', '@nestjs/terminus': '^10.0.0' },
      ['nestjs/core'],
      [...always, 'nestjs-testing-jest'].sort(),
    ],
    [
      'a current stack',
      {
        ...nest(12),
        '@nestjs/authentication': '^1.0.0',
        '@nestjs/authorization': '^1.0.0',
        '@nestjs/config': '^12.0.0',
        '@nestjs/mongoose': '^12.0.0',
        '@prisma/client': '^7.0.0',
        mongoose: '^9.0.0',
        typeorm: '^1.0.0',
      },
      [
        'nestjs/core',
        'nestjs/v11',
        'nestjs/v12',
        'typeorm/core',
        'typeorm/v1',
        'prisma/core',
        'prisma/v7',
        'mongoose/core',
        'mongoose/v9',
        'config/core',
        'config/v4',
        'config/v12',
        'auth/authentication',
        'auth/authorization',
      ],
      [...always, 'nestjs-config', 'nestjs-mongoose', 'nestjs-prisma', 'nestjs-typeorm'].sort(),
    ],
    ['no NestJS', { express: '^5.0.0' }, [], []],
  ])('%s', (_name, dependencies, guidelines, skills) => {
    expect(select(dependencies).ids).toEqual({ guidelines, skills });
  });
});

describe('content rules', () => {
  // `latest` has no known version, so every resource of a listed package is selected.
  const all = () =>
    select(
      Object.fromEntries(
        [
          ...Object.keys(nest(12)),
          '@nestjs/authentication',
          '@nestjs/authorization',
          '@nestjs/bullmq',
          '@nestjs/cache-manager',
          '@nestjs/config',
          '@nestjs/event-emitter',
          '@nestjs/graphql',
          '@nestjs/jwt',
          '@nestjs/microservices',
          '@nestjs/mongoose',
          '@nestjs/passport',
          '@nestjs/schedule',
          '@nestjs/swagger',
          '@nestjs/terminus',
          '@nestjs/websockets',
          '@prisma/client',
          'class-validator',
          'drizzle-orm',
          'mongoose',
          'typeorm',
        ].map((name) => [name, 'latest']),
      ),
    );

  it('targets a package and version range in every file', () => {
    const { guidelines, skills } = all();
    expect(guidelines.length).toBeGreaterThan(15);
    expect(skills).toHaveLength(readdirSync(join(resources, 'skills')).length);
    for (const { id, meta } of [...guidelines, ...skills]) {
      expect(meta.package, id).toBeTruthy();
      expect(meta.versionRange, id).toBeTruthy();
    }
  });

  it('follows the Agent Skills naming rules', () => {
    for (const { id, meta } of all().skills) {
      expect(meta.name).toBe(id);
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(id.length).toBeLessThanOrEqual(64);
      expect(meta.description?.length).toBeLessThanOrEqual(1024);
    }
  });

  it('keeps version notes under the heading of their own topic', () => {
    let topic = '';
    for (const { id, body } of all().guidelines) {
      if (body.trimStart().startsWith('## ')) topic = id.split('/')[0]!;
      expect(id.split('/')[0]).toBe(topic);
    }
  });

  it('keeps the always-loaded guidelines small', () => {
    const size = all().guidelines.reduce((sum, g) => sum + g.body.length, 0);
    expect(size).toBeLessThan(10_000);
  });
});
