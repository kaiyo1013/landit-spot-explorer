import { Type } from "class-transformer";
import { IsLatitude, IsLongitude, IsNumber, IsPositive } from "class-validator";

export class GetSpotsNearbyQueryDto {
  @Type(() => Number)
  @IsLatitude()
  lat!: number;

  @Type(() => Number)
  @IsLongitude()
  lng!: number;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  radius!: number;
}
