export type SpotResponse = {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string;
};

export type NearbySpotResponse = SpotResponse & {
  distance: number; // km
};
