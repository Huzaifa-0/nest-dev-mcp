---
name: nestjs-bullmq
description: Run background jobs in NestJS with @nestjs/bullmq. Use when adding a queue, producer or worker, when jobs fail, repeat or never run, or when testing queue code.
metadata:
  package: '@nestjs/bullmq'
  versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
---

# Queues with BullMQ

## Setup

```ts
// src/mail/mail.module.ts
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MailProcessor } from './mail.processor';
import { MailService } from './mail.service';

@Module({
  imports: [BullModule.registerQueue({ name: 'mail' })],
  providers: [MailService, MailProcessor],
  exports: [MailService],
})
export class MailModule {}
```

Set the Redis connection once in the root module with `BullModule.forRoot({ connection })`, or `forRootAsync()` to read it from configuration.

## Producer

```ts
// src/mail/mail.service.ts
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

export interface WelcomeJob {
  userId: number;
}

@Injectable()
export class MailService {
  constructor(@InjectQueue('mail') private readonly queue: Queue<WelcomeJob>) {}

  async sendWelcome(userId: number): Promise<void> {
    await this.queue.add(
      'welcome',
      { userId },
      {
        jobId: `welcome-${userId}`,
        attempts: 5,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    );
  }
}
```

- The default is one attempt, and finished jobs stay in Redis forever. Set `attempts`, `backoff` and the `removeOn...` options, or give them once as `defaultJobOptions`.
- Send ids, not entities. Data is stored as JSON, so dates become strings and the record may change before the job runs.
- A job whose `jobId` still exists is ignored without an error. The id must not contain `:`.
- Add the job after the database transaction commits. A worker can start before the row is visible.

## Worker

```ts
// src/mail/mail.processor.ts
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import type { WelcomeJob } from './mail.service';

@Processor('mail', { concurrency: 5 })
export class MailProcessor extends WorkerHost {
  private readonly logger = new Logger(MailProcessor.name);

  async process(job: Job<WelcomeJob>): Promise<void> {
    switch (job.name) {
      case 'welcome':
        this.logger.log(`Welcome mail for user ${job.data.userId}`);
        return;
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    this.logger.error(`Job ${job?.id} failed: ${error.message}`, error.stack);
  }
}
```

- One processor class handles every job name of its queue. `@Process('name')` belongs to the older `@nestjs/bull`.
- Throw to retry. Throw `UnrecoverableError` from `bullmq` when a retry cannot help.
- A job can run twice, for example after a crash. Make the work safe to repeat.

## Repeating jobs

Call `queue.upsertJobScheduler('nightly', { pattern: '0 2 * * *' }, { name: 'report' })` at startup (BullMQ 5.16 and later). The same id updates the schedule instead of adding a second one.

## Common problems

- **Jobs stay waiting:** the processor is not in `providers`, or the queue names differ. `list_event_handlers` shows which processors exist.
- **`Nest can't resolve dependencies` with `BullQueue_mail`:** the module of the producer lacks `registerQueue({ name: 'mail' })`.
- **Tests hang:** a real connection is open. Replace the queue with `{ provide: getQueueToken('mail'), useValue: { add: jest.fn() } }`, with `getQueueToken` from `@nestjs/bullmq`. Test `process()` by calling it with a plain object.
