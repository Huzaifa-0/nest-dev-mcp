import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  // Dev only: production installs do not contain nest-dev-mcp.
  const logger =
    process.env.NODE_ENV === 'production'
      ? undefined
      : new (await import('nest-dev-mcp/logger')).DevMcpLogger();
  const app = await NestFactory.create(AppModule, { logger });
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
