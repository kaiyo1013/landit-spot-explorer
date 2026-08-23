import { Column, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

@Entity({ name: "spots" })
export class Spot {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id!: string;

  @Column({ type: "text" })
  name!: string;

  @Column({ type: "text" })
  category!: string;

  @Column({ type: "text" })
  address!: string;

  @Index({ spatial: true })
  @Column({ type: "geography", spatialFeatureType: "Point", srid: 4326 })
  location!: string;
}
