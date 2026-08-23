import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SpotsModule } from './spots/spots.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const env = (key: string) => config.getOrThrow<string>(key);
        return {
          type: 'postgres' as const,
          host: env('DATABASE_HOST'),
          port: Number(env('DATABASE_PORT')),
          username: env('DATABASE_USER'),
          password: env('DATABASE_PASSWORD'),
          database: env('DATABASE_NAME'),
          autoLoadEntities: true,
          synchronize: true,
        };
      },
    }),
    SpotsModule,
  ],
})
export class AppModule {}
