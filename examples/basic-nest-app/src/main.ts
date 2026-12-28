import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  // Dev only: production installs do not contain nest-boost.
  const logger =
    process.env.NODE_ENV === 'production'
      ? undefined
      : new (await import('@nest-boost/cli/logger')).NestBoostLogger();
  const app = await NestFactory.create(AppModule, { logger });
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
