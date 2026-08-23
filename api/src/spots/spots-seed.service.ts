import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { parse } from "csv-parse/sync";
import { existsSync, readFileSync } from "node:fs";
import { DataSource } from "typeorm";

type SeedRow = {
  name: string;
  category: string;
  address: string;
  lat: string;
  long: string;
};

@Injectable()
export class SpotsSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SpotsSeedService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap() {
    const seedFile =
      process.env.SEED_FILE_PATH ?? "/app/seed/landit_coding_test_seed.csv";
    if (!existsSync(seedFile)) {
      this.logger.warn(
        `Seed file not found: ${seedFile}. Starting without spot data.`,
      );
      return;
    }

    const [{ count }] = await this.dataSource.query(
      "SELECT COUNT(*)::int AS count FROM spots",
    );
    if (count > 0) return;

    const rows = parse(readFileSync(seedFile), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as SeedRow[];
    for (const row of rows) {
      await this.dataSource.query(
        `INSERT INTO spots (name, category, address, location)
         VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography)`,
        [
          row.name,
          row.category,
          row.address,
          Number(row.long),
          Number(row.lat),
        ],
      );
    }
    this.logger.log(`Imported ${rows.length} spots from ${seedFile}`);
  }
}
