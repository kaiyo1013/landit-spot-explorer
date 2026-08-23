"use client";

import type { ChangeEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedCallback } from "use-debounce";

type Spot = {
  id: string;
  name: string;
  category: string;
  address: string;
  lat: number;
  lng: number;
};

type NearbySpot = Spot & {
  distance: number;
};

type BoundsQuery = {
  swLat: number;
  swLng: number;
  neLat: number;
  neLng: number;
};

declare global {
  interface Window {
    initGoogleMaps?: () => void;
  }
}

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001";
const googleMapsApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
const initialCenter = { lat: 35.681236, lng: 139.767125 };
const earthRadiusKm = 6371;

const toRadians = (degrees: number) => {
  return (degrees * Math.PI) / 180;
};

/**
 * 2点間の距離計算関数
 **/
const calculateDistanceKm = (
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
) => {
  const latDistance = toRadians(destination.lat - origin.lat);
  const lngDistance = toRadians(destination.lng - origin.lng);
  const originLat = toRadians(origin.lat);
  const destinationLat = toRadians(destination.lat);

  const a =
    Math.sin(latDistance / 2) ** 2 +
    Math.cos(originLat) *
      Math.cos(destinationLat) *
      Math.sin(lngDistance / 2) ** 2;

  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

function loadGoogleMaps(apiKey: string): Promise<typeof google.maps> {
  if (window.google?.maps) {
    return Promise.resolve(window.google.maps);
  }

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-google-maps="true"]',
    );

    window.initGoogleMaps = () => {
      if (!window.google?.maps) {
        reject(new Error("Google Maps API failed to load."));
        return;
      }

      resolve(window.google.maps);
    };

    if (existingScript) {
      return;
    }

    const script = document.createElement("script");
    const params = new URLSearchParams({
      key: apiKey,
      callback: "initGoogleMaps",
      language: "ja",
      region: "JP",
    });

    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMaps = "true";
    script.onerror = () => reject(new Error("Google Maps API script failed."));

    document.head.appendChild(script);
  });
}

type SearchMode = "bounds" | "nearby";

export default function Home() {
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);
  const circleRef = useRef<google.maps.Circle | null>(null);
  const geocoderRef = useRef<google.maps.Geocoder | null>(null);
  const skipNextBoundsSearchRef = useRef(false);
  const viewedBoundsRef = useRef<BoundsQuery[]>([]);
  const [spots, setSpots] = useState<NearbySpot[]>([]);
  const spotCacheRef = useRef<Map<string, Spot>>(new Map());
  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const [centerAddress, setCenterAddress] = useState("住所取得前");
  const [radius, setRadius] = useState("2");
  const [searchMode, setSearchMode] = useState<SearchMode>("bounds");
  const [status, setStatus] = useState(
    "Google Maps API key を設定してください。",
  );
  const [isLoading, setIsLoading] = useState(false);

  const hasApiKey = googleMapsApiKey.length > 0;

  const fetchInBounds = useDebouncedCallback(async (bounds: BoundsQuery) => {
    setIsLoading(true);
    setStatus("表示範囲内のスポットを検索中...");

    try {
      const params = new URLSearchParams({
        swLat: String(bounds.swLat),
        swLng: String(bounds.swLng),
        neLat: String(bounds.neLat),
        neLng: String(bounds.neLng),
      });
      const response = await fetch(
        `${apiBaseUrl}/spots/in-bounds?${params.toString()}`,
      );

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = (await response.json()) as NearbySpot[];
      circleRef.current?.setMap(null);
      circleRef.current = null;
      setSpots(data);
      updateSpotCache(data);
      setSearchMode("bounds");
      setStatus(`${data.length}件のスポットを表示しています。`);
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "スポット検索に失敗しました。",
      );
    } finally {
      setIsLoading(false);
    }
    // 地図の移動や拡大縮小などの操作のたびに
    // APIコールしていてはバックエンドの負荷が高いので、600msの間隔でAPIを間引く
  }, 600);

  const fetchNearby = useCallback(async () => {
    const map = mapRef.current;
    const center = map?.getCenter();
    const radiusValue = Number(radius);

    if (!map || !center) {
      return;
    }

    if (!radius || !Number.isFinite(radiusValue) || radiusValue <= 0) {
      setStatus("半径には0より大きい数値を入力してください。");
      return;
    }

    fetchInBounds.cancel();
    setIsLoading(true);
    setStatus("中心地点から近いスポットを検索中...");

    try {
      const params = new URLSearchParams({
        lat: String(center.lat()),
        lng: String(center.lng()),
        radius: String(radiusValue),
      });
      const response = await fetch(
        `${apiBaseUrl}/spots/nearby?${params.toString()}`,
      );

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = (await response.json()) as NearbySpot[];
      const maps = window.google?.maps;

      if (maps) {
        circleRef.current?.setMap(null);
        circleRef.current = new maps.Circle({
          map,
          center,
          radius: radiusValue * 1000,
          strokeColor: "#0f172a",
          strokeOpacity: 0.75,
          strokeWeight: 2,
          fillColor: "#2563eb",
          fillOpacity: 0.12,
        });

        const circleBounds = circleRef.current.getBounds();

        if (circleBounds) {
          skipNextBoundsSearchRef.current = true;
          map.fitBounds(circleBounds, 48);
        }
      }

      setSpots(data);
      updateSpotCache(data);
      setSearchMode("nearby");
      setStatus(
        `半径${radiusValue}km以内のスポットを${data.length}件表示しています。`,
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "半径検索に失敗しました。",
      );
    } finally {
      setIsLoading(false);
    }
  }, [fetchInBounds, radius]);

  const updateSpotCache = useCallback((data: Spot[]) => {
    data.forEach((e) => {
      spotCacheRef.current.set(e.id, e);
    });
  }, []);

  const reverseGeocodeCenter = useCallback(() => {
    const map = mapRef.current;
    const center = map?.getCenter();
    const geocoder = geocoderRef.current;

    if (!center || !geocoder) {
      return;
    }

    geocoder.geocode({ location: center }, (results, geocodeStatus) => {
      if (geocodeStatus === "OK" && results?.[0]) {
        setCenterAddress(results[0].formatted_address);
        return;
      }

      setCenterAddress("住所を取得できませんでした。");
    });
  }, []);

  const updateMarkers = useCallback((nextSpots: Spot[]) => {
    const map = mapRef.current;
    const maps = window.google?.maps;

    if (!map || !maps) {
      return;
    }

    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = nextSpots.map((spot) => {
      const marker = new maps.Marker({
        map,
        position: { lat: spot.lat, lng: spot.lng },
        title: spot.name,
      });

      marker.addListener("click", () => {
        setSelectedSpot(spot);
        map.panTo({ lat: spot.lat, lng: spot.lng });
      });

      return marker;
    });
  }, []);

  useEffect(() => {
    updateMarkers(Array.from(spotCacheRef.current.values()));
  }, [spotCacheRef.current, spots, updateMarkers]);

  useEffect(() => {
    if (!hasApiKey || !mapElementRef.current) {
      return;
    }

    let idleListener: google.maps.MapsEventListener | null = null;

    loadGoogleMaps(googleMapsApiKey)
      .then((maps) => {
        if (!mapElementRef.current) {
          return;
        }

        const map = new maps.Map(mapElementRef.current, {
          center: initialCenter,
          zoom: 13,
          mapTypeControl: false,
          fullscreenControl: false,
          streetViewControl: false,
        });

        mapRef.current = map;
        geocoderRef.current = new maps.Geocoder();
        setStatus("地図を読み込みました。");

        const searchVisibleBounds = () => {
          // 半径検索後の fitBounds が発火させる idle だけは bounds 検索しない
          if (skipNextBoundsSearchRef.current) {
            skipNextBoundsSearchRef.current = false;
            return;
          }

          const bounds = map.getBounds();

          if (!bounds) {
            return;
          }

          const sw = bounds.getSouthWest();
          const ne = bounds.getNorthEast();
          const center = map.getCenter();

          if (!center) {
            return;
          }

          reverseGeocodeCenter();

          const currentBounds = {
            swLat: sw.lat(),
            swLng: sw.lng(),
            neLat: ne.lat(),
            neLng: ne.lng(),
          };

          // 現在の地図表示範囲が過去に表示した範囲内であればAPIを叩かない
          const isContainBounds = (() => {
            return viewedBoundsRef.current.some((viewedBound) => {
              return (
                viewedBound.swLat <= currentBounds.swLat &&
                viewedBound.swLng <= currentBounds.swLng &&
                viewedBound.neLat >= currentBounds.neLat &&
                viewedBound.neLng >= currentBounds.neLng
              );
            });
          })();

          // 過去に表示した範囲内であるときの処理
          if (isContainBounds) {
            const currentCenter = { lat: center.lat(), lng: center.lng() };
            const cachedSpotsInCurrentBounds = Array.from(
              spotCacheRef.current.values(),
            )
              .filter((spot) => {
                return (
                  currentBounds.swLat <= spot.lat &&
                  spot.lat <= currentBounds.neLat &&
                  currentBounds.swLng <= spot.lng &&
                  spot.lng <= currentBounds.neLng
                );
              })
              .map((spot) => {
                return {
                  ...spot,
                  distance: calculateDistanceKm(currentCenter, spot),
                };
              });

            setSpots([...cachedSpotsInCurrentBounds]);
            return;
          }

          fetchInBounds(currentBounds);
          viewedBoundsRef.current.push(currentBounds);
        };

        idleListener = map.addListener("idle", searchVisibleBounds);
        searchVisibleBounds();
      })
      .catch((error) => {
        setStatus(
          error instanceof Error
            ? error.message
            : "地図の読み込みに失敗しました。",
        );
      });

    return () => {
      idleListener?.remove();
    };
  }, [fetchInBounds, hasApiKey, reverseGeocodeCenter, spotCacheRef.current]);

  const spotListTitle = useMemo(() => {
    if (searchMode === "nearby") {
      return `半径${radius}km以内`;
    }

    return "表示範囲内";
  }, [radius, searchMode]);

  const onChangeRadius = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;

    // 数値を入力した時は、一度Numberに変換後Stringで保持
    if (/^0\d/.test(nextValue)) {
      setRadius(String(Number(nextValue)));
      return;
    }
    // 空文字も入力値として許容する
    setRadius(nextValue);
  }, []);

  return (
    <main className="h-dvh overflow-hidden bg-slate-950 text-slate-900">
      <div className="grid h-full grid-cols-1 grid-rows-[45dvh_minmax(0,1fr)] lg:grid-cols-[380px_minmax(0,1fr)] lg:grid-rows-1">
        <aside className="order-2 z-10 flex min-h-0 flex-col overflow-hidden border-r border-slate-200 bg-white lg:order-1">
          <div className="shrink-0 border-b border-slate-200 p-5">
            <p className="text-sm font-medium text-slate-500">Landit</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              Spot Explorer
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              地図の表示範囲、または中心地点からの半径でスポットを検索します。
            </p>
          </div>

          <div className="shrink-0 space-y-4 border-b border-slate-200 p-5">
            <div>
              <label
                htmlFor="radius"
                className="text-sm font-medium text-slate-700"
              >
                半径検索
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="radius"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={radius}
                  onChange={onChangeRadius}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void fetchNearby()}
                  disabled={!hasApiKey || isLoading}
                  className="shrink-0 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  検索
                </button>
              </div>
            </div>

            <div className="rounded-md bg-slate-50 p-3">
              <p className="text-xs font-medium uppercase text-slate-500">
                中心地点の住所
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-700">
                {centerAddress}
              </p>
            </div>

            <p className="text-sm text-slate-600">{status}</p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">
                {spotListTitle}
              </h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                {spots.length}件
              </span>
            </div>

            <div className="space-y-3">
              {spots.map((spot) => (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => {
                    setSelectedSpot(spot);
                    mapRef.current?.panTo({ lat: spot.lat, lng: spot.lng });
                  }}
                  className="w-full rounded-md border border-slate-200 p-4 text-left hover:border-slate-400"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{spot.name}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {spot.category}
                      </p>
                    </div>
                    {typeof spot.distance === "number" ? (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
                        {spot.distance.toFixed(2)}km
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-600">
                    {spot.address}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <section className="order-1 relative min-h-0 overflow-hidden bg-slate-900 lg:order-2">
          <div ref={mapElementRef} className="h-full w-full" />

          {!hasApiKey ? (
            <div className="absolute inset-0 grid place-items-center bg-slate-950 p-6 text-white">
              <div className="max-w-md rounded-lg border border-white/10 bg-white/10 p-6 backdrop-blur">
                <h2 className="text-lg font-semibold">
                  Google Maps API key が未設定です
                </h2>
                <p className="mt-3 text-sm leading-6 text-slate-200">
                  `.env` または docker compose の環境変数に
                  `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
                  を設定すると地図が表示されます。
                </p>
              </div>
            </div>
          ) : null}

          {selectedSpot ? (
            <div className="absolute bottom-5 left-5 right-5 rounded-lg bg-white p-4 shadow-lg lg:left-auto lg:w-96">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold">{selectedSpot.name}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {selectedSpot.category}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSpot(null)}
                  className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-600"
                >
                  閉じる
                </button>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {selectedSpot.address}
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
