import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { readServiceConfig } from '../../config/config';
import { Database } from './database';
import { databaseOptions, SERVICE_LIMITS } from './database-options';

function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl, SERVICE_LIMITS)).initialize();
}

@Global()
@Module({
  providers: [{ provide: DataSource, useFactory: connectDatabase }, Database],
  exports: [Database],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  async onApplicationShutdown(): Promise<void> {
    await this.source.destroy();
  }
}
