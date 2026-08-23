import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { GetSpotsInBoundsQueryDto } from "./dto/spot-in-bound.dto";
import { Spot } from "./spot.entity";
import { NearbySpotResponse, SpotResponse } from "./types/spot-response.type";
import { GetSpotsNearbyQueryDto } from "./dto/spot-nearby.dto";

@Injectable()
export class SpotsService {
  constructor(
    @InjectRepository(Spot)
    private readonly spotRepository: Repository<Spot>,
  ) {}

  async findSpotsInBounds(
    query: GetSpotsInBoundsQueryDto,
  ): Promise<SpotResponse[]> {
    const { swLat, swLng, neLat, neLng } = query;

    if (swLat > neLat || swLng > neLng) {
      throw new BadRequestException(
        "swLat/swLng must be southwest of neLat/neLng.",
      );
    }

    const rows = await this.spotRepository.query<Array<SpotResponse>>(
      `
        SELECT
          id::text AS id,
          name,
          category,
          address,
          ST_Y(location::geometry) AS lat,
          ST_X(location::geometry) AS lng
        FROM spots
        WHERE ST_Intersects(
          location::geometry,
          ST_MakeEnvelope($1, $2, $3, $4, 4326)
        )
        ORDER BY id ASC
      `,
      [swLng, swLat, neLng, neLat],
    );

    return rows;
  }

  async findSpotsNearby(
    query: GetSpotsNearbyQueryDto,
  ): Promise<NearbySpotResponse[]> {
    const { lat, lng, radius } = query;

    const rows = await this.spotRepository.query<Array<NearbySpotResponse>>(
      `
        WITH center_point AS (
          SELECT ST_SetSRID(
            ST_MakePoint($1::double precision, $2::double precision),
            4326
          )::geography
          AS location
        )
        SELECT
          s.id::text AS id,
          s.name,
          s.category,
          s.address,
          ST_Y(s.location::geometry) AS lat,
          ST_X(s.location::geometry) AS lng,
          ST_Distance(s.location, center_point.location) / 1000 AS distance
        FROM spots AS s
        CROSS JOIN center_point
        WHERE ST_DWithin(
          s.location,
          center_point.location,
          $3::double precision * 1000
        )
        ORDER BY distance ASC;
      `,
      [lng, lat, radius],
    );
    return rows;
  }
}
