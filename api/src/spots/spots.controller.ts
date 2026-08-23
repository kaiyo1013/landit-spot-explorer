import { Controller, Get, Query } from "@nestjs/common";
import { GetSpotsInBoundsQueryDto } from "./dto/spot-in-bound.dto";
import { SpotsService } from "./spots.service";
import { NearbySpotResponse, SpotResponse } from "./types/spot-response.type";
import { GetSpotsNearbyQueryDto } from "./dto/spot-nearby.dto";

@Controller("spots")
export class SpotsController {
  constructor(private readonly spotsService: SpotsService) {}

  @Get("in-bounds")
  async getSpotsInBounds(
    @Query() query: GetSpotsInBoundsQueryDto,
  ): Promise<SpotResponse[]> {
    return this.spotsService.findSpotsInBounds(query);
  }

  @Get("nearby")
  async getSpotsNearby(
    @Query() query: GetSpotsNearbyQueryDto,
  ): Promise<NearbySpotResponse[]> {
    return this.spotsService.findSpotsNearby(query);
  }
}
