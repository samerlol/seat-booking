import { Global, Module } from '@nestjs/common';
import { Jobs } from './job-queue';

@Global()
@Module({ providers: [Jobs], exports: [Jobs] })
export class QueueModule {}
