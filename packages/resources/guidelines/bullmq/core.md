---
package: '@nestjs/bullmq'
versionRange: '^10.0.0 || ^11.0.0 || ^12.0.0'
order: 60
---

## Queues (BullMQ)

- A worker extends `WorkerHost`, has one `process(job)` method, and is listed in `providers`. `@Process()` is from the older `@nestjs/bull`.
- Set `attempts` and `backoff`. The default is one attempt.
- Jobs can run more than once. Make them safe to repeat, and pass ids instead of entities.
