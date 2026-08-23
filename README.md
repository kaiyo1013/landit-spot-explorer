# Landit Spot Explorer

Google Maps 上でスポットを検索・表示するアプリケーションです。

地図の表示範囲によるスポット検索、中心地点からの半径検索、Google Maps API による逆ジオコーディングに対応しています。

## 環境構築

Docker Desktop を起動し、プロジェクトルートで `.env` を作成します。

```bash
cp .env.example .env
```

Google Maps API key を発行し、`.env` に設定してください。

```env
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

Google Cloud 側では以下の API を有効化します。

- Maps JavaScript API
- Geocoding API

ブラウザで利用する key のため、HTTP referrer 制限を設定することを推奨します。

ローカル開発では以下を許可します。

```text
http://localhost:3000/*
```

CSV は `api/seed/landit_coding_test_seed.csv` に配置します。

想定 CSV ヘッダー:

```csv
name,category,lat,long,address
```

## 実行手順

起動:

```bash
docker compose up --build
```

バックグラウンドで起動する場合:

```bash
docker compose up -d --build
```

起動後、以下にアクセスします。

- Web: http://localhost:3000
- API: http://localhost:3001

停止:

```bash
docker compose down
```

DB volume も削除して、CSV の自動インポートを最初から確認する場合:

```bash
docker compose down -v
docker compose up --build
```

投入件数確認:

```bash
docker compose exec db psql -U landit -d landit -c "SELECT COUNT(*) FROM spots;"
```

API 動作確認:

```bash
curl "http://localhost:3001/spots/in-bounds?swLat=35.65&swLng=139.70&neLat=35.72&neLng=139.85"
```

```bash
curl "http://localhost:3001/spots/nearby?lat=35.658581&lng=139.745433&radius=1.2"
```

API build:

```bash
cd api
npm run build
```

Web build:

```bash
cd web
npm run build
```

## 使用した主要ライブラリとその選定理由（技術スタック・制約以外で採用したライブラリのみ）

- Google Maps JavaScript API
  - 画面上に表示される地図の網羅性・正確性がUXに直結するため、地図ライブラリの中で最も品質の良いものを採用しました。
- Google Geocoding API
  - 地図中心地点の緯度経度から住所を表示する逆ジオコーディングに利用しています。
- use-debounce
  - 地図のドラッグやズームのたびに API が過剰に呼ばれないよう、表示範囲検索を debounce するために採用しました。

## 実装時に特に工夫した点、および技術的な判断を行った箇所

### バックエンド

- スポット位置は PostgreSQL の通常カラムではなく、PostGIS の `geography(Point, 4326)` として保持しています。
- 距離計算を地球上の座標として扱えるため、半径検索では `ST_DWithin`、距離算出では `ST_Distance` を利用しています。
- 表示範囲検索では `ST_MakeEnvelope` と `ST_Intersects` を使っています。レスポンスでは `ST_Y(location::geometry)` を `lat`、`ST_X(location::geometry)` を `lng` として返しています。
- 半径検索 API の `radius` は km 単位で受け取り、SQL 内で m に変換しています。小数の半径にも対応するため、PostgreSQL 側で `double precision` に明示 cast しています。
- CSV は API 起動時に自動投入されます。すでに DB にデータが存在する場合は seed をスキップし、`docker compose up` のたびに重複登録されないようにしています。

### フロントエンド

- フロントエンドでは、取得済みスポットをメモリ上にキャッシュしています。地図上の marker はキャッシュ済みスポットを表示し、検索結果リストは現在の検索条件に合うスポットを表示するよう分離しました。
- 一度取得済みの bounds に現在の表示範囲が完全に含まれる場合は、バックエンド API を再実行せず、キャッシュ済みスポットから現在 bounds 内のスポットを抽出します。これにより、地図を戻した時の再検索を抑えています。
- 地図操作による API 呼び出しは `use-debounce` で間引いています。また、半径検索後に `fitBounds()` で地図を自動調整した際、その `idle` イベントで不要な bounds 検索が走らないよう、次の bounds 検索だけを skip する ref を用意しています。
- 半径検索時には `google.maps.Circle` で検索円を表示し、円全体が地図内に収まるように `map.fitBounds()` を実行しています。

## 時間が足りず実装を簡略化した箇所や、今後の改善点（あれば）

- 取得済み bounds の管理は、「現在の表示範囲が過去に取得した単一 bounds に完全に含まれるか」で判定しています。そのため、複数の取得済み bounds を組み合わせればカバーできるケースでも API を再実行する場合があります。より厳密に最適化するなら、地図をタイルやグリッドに分割して取得済み領域を管理する方式が考えられます。
- フロントエンドのスポットキャッシュはメモリ上のみで、画面リロード時には破棄されます。必要であれば sessionStorage や IndexedDB を使った永続化も検討できます。
- このプロジェクトは小規模であるため、今回はソースコードの責務分離やリファクタリングなどは最低限にしています。今後規模が大きくなっていくようであればそれらを検討する必要があります。
- 自動テストのためのテストコードは一切実装しておらず、手動打鍵による動作確認に留めております。実運用CICDを考えるのであれば、自動テストの拡充も考えることになると思います。
