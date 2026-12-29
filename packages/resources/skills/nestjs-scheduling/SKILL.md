---
name: nestjs-scheduling
description: Run recurring work in NestJS with @nestjs/schedule. Use when adding a cron job, interval or timeout, reading a schedule from configuration, or when a job runs twice, overlaps, never runs, or runs at the wrong hour.
metadata:
  package: '@nestjs/schedule'
  versionRange: '^4.0.0 || ^5.0.0 || ^6.0.0 || ^12.0.0'
---

# Scheduled jobs

Call `ScheduleModule.forRoot()` once, in the root module. From NestJS 11, a second `forRoot()` in another module makes every job run twice.

## A cron job

```ts
// src/reports/reports.scheduler.ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ReportsService } from './reports.service';

@Injectable()
export class ReportsScheduler {
  private readonly logger = new Logger(ReportsScheduler.name);

  constructor(private readonly reports: ReportsService) {}

  @Cron('0 0 2 * * *', { name: 'daily-report', timeZone: 'Europe/Paris' })
  async createDailyReport(): Promise<void> {
    const count = await this.reports.createMissing();
    this.logger.log(`Created ${count} reports`);
  }
}
```

- With six fields, the first is **seconds**. `* 0 2 * * *` runs 60 times at 2:00.
- Set `timeZone`. The default is the time zone of the server, which is often UTC. Between 2:00 and 3:00, a job can be skipped or repeated when the clocks change.
- Keep the job thin and call a service, so tests and an admin route can run the same work.
- Work out what is missing instead of assuming the last run succeeded. A job is not repeated if the app was down at that time.

## Overlap and several instances

- If a run takes longer than the interval, the next one starts beside it. Set `waitForCompletion: true` (`@nestjs/schedule` 5 and later). On version 4, keep a `running` flag.
- **Every instance of the app runs every job.** With more than one, use a repeating BullMQ job (`queue.upsertJobScheduler()`), take a database lock first, or run the jobs in one separate process.

## A schedule from configuration

Decorators are read before `ConfigModule` loads `.env`, so `@Cron(process.env.REPORT_CRON)` is often `undefined`. Register the job at startup:

```ts
// src/reports/configured.scheduler.ts
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ReportsService } from './reports.service';

@Injectable()
export class ConfiguredScheduler implements OnModuleInit {
  private readonly logger = new Logger(ConfiguredScheduler.name);

  constructor(
    private readonly registry: SchedulerRegistry,
    private readonly reports: ReportsService,
  ) {}

  onModuleInit() {
    const job = CronJob.from({
      cronTime: process.env.REPORT_CRON ?? '0 0 2 * * *',
      timeZone: 'Europe/Paris',
      onTick: () => this.run(),
    });
    this.registry.addCronJob('configured-report', job);
    job.start();
  }

  private async run(): Promise<void> {
    try {
      await this.reports.createMissing();
    } catch (error) {
      this.logger.error('Report failed', (error as Error).stack);
    }
  }
}
```

- Keep the `try`. Methods with `@Cron()` get their errors logged by Nest. Jobs you create yourself do not.
- Install `cron` in the same version that `@nestjs/schedule` depends on, or the types do not match.

## A job never runs

- `list_event_handlers` does not show it: the class is not in `providers`.
- It is shown: check `ScheduleModule.forRoot()`, and that the provider is a singleton. Request scope, also through a dependency, stops it, and Nest logs a warning.
- In tests, jobs start with `app.init()`. Call the method directly, and `await app.close()` so timers do not keep the process alive.
