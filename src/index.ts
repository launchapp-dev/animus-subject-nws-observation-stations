import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-nws-observation-stations";
const VERSION = "0.1.0";
const SUBJECT_KIND = "nws.observation_station";
const DEFAULT_API_URL = "https://api.weather.gov";
const DEFAULT_STATE = "MD";

interface Config {
  apiUrl: string;
  state?: string;
  ids?: string;
  provider?: string;
  localQuery?: string;
  limit: number;
}

interface QuantitativeValue {
  unitCode?: string;
  value?: number | null;
}

interface PointGeometry {
  type?: string;
  coordinates?: [number, number] | number[];
}

interface NwsStationProperties {
  "@id"?: string;
  "@type"?: string;
  elevation?: QuantitativeValue;
  stationIdentifier?: string;
  name?: string;
  timeZone?: string;
  provider?: string;
  subProvider?: string;
  forecast?: string;
  county?: string;
  fireWeatherZone?: string;
}

interface NwsStationFeature {
  id?: string;
  type?: string;
  geometry?: PointGeometry | null;
  properties?: NwsStationProperties;
}

interface NwsStationResponse {
  type?: string;
  title?: string;
  features?: NwsStationFeature[];
  pagination?: { next?: string };
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readOptionalFilter(name: string): string | undefined {
  const value = optionalEnv(name);
  if (!value) return undefined;
  if (["*", "all", "any"].includes(value.toLowerCase())) return undefined;
  return value;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("NWS_OBSERVATION_STATIONS_API_URL"), DEFAULT_API_URL),
    state: readOptionalFilter("NWS_OBSERVATION_STATIONS_STATE") ?? DEFAULT_STATE,
    ids: readOptionalFilter("NWS_OBSERVATION_STATIONS_IDS"),
    provider: readOptionalFilter("NWS_OBSERVATION_STATIONS_PROVIDER"),
    localQuery: optionalEnv("NWS_OBSERVATION_STATIONS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("NWS_OBSERVATION_STATIONS_LIMIT"), 100, 500),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function compact(value: string | undefined | null): string | undefined {
  return value?.replace(/\s+/g, " ").trim() || undefined;
}

function normalized(value: string | number | undefined | null, maxLength = 64): string | undefined {
  const trimmed = value === undefined || value === null ? undefined : String(value).trim();
  if (!trimmed) return undefined;
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/g, "") || undefined;
}

function stationKey(feature: NwsStationFeature): string {
  const key = compact(feature.properties?.stationIdentifier) ?? compact(feature.id?.split("/").pop());
  if (!key) throw new Error("NWS observation station record is missing stationIdentifier");
  return key;
}

function stationSubjectId(feature: NwsStationFeature): string {
  return `${SUBJECT_KIND}:${encodePart(stationKey(feature))}`;
}

function parseStationSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const stationId = decodePart(raw).trim();
  if (!stationId) throw new Error(`expected id '${SUBJECT_KIND}:<station-id>', got '${id}'`);
  return stationId.toUpperCase();
}

function zoneId(url: string | undefined): string | undefined {
  return compact(url)?.split("/").pop();
}

function nativeStatus(feature: NwsStationFeature): string {
  const provider = compact(feature.properties?.provider);
  return provider ? `provider:${provider}` : "station";
}

function statusFromRecord(_feature: NwsStationFeature): SubjectStatus {
  return "ready";
}

function priorityFromRecord(feature: NwsStationFeature): number {
  const provider = compact(feature.properties?.provider)?.toUpperCase() ?? "";
  if (provider.includes("ASOS") || provider.includes("AWOS")) return 2;
  return 3;
}

function titleFromRecord(feature: NwsStationFeature): string {
  const props = feature.properties ?? {};
  return `${compact(props.name) ?? stationKey(feature)} (${stationKey(feature)})`;
}

function descriptionFromRecord(feature: NwsStationFeature): string {
  const props = feature.properties ?? {};
  const coords = feature.geometry?.coordinates;
  const location = Array.isArray(coords) && coords.length >= 2 ? `Coordinates: ${coords[1]}, ${coords[0]}` : undefined;
  const elevation = props.elevation?.value !== null && props.elevation?.value !== undefined ? `Elevation: ${props.elevation.value} ${props.elevation.unitCode ?? ""}`.trim() : undefined;
  const parts = [
    props.provider ? `Provider: ${props.provider}` : undefined,
    props.subProvider ? `Sub-provider: ${props.subProvider}` : undefined,
    props.timeZone ? `Time zone: ${props.timeZone}` : undefined,
    elevation,
    zoneId(props.forecast) ? `Forecast zone: ${zoneId(props.forecast)}` : undefined,
    zoneId(props.county) ? `County zone: ${zoneId(props.county)}` : undefined,
    zoneId(props.fireWeatherZone) ? `Fire weather zone: ${zoneId(props.fireWeatherZone)}` : undefined,
    location,
  ].filter((value): value is string => Boolean(value && value.trim()));
  return parts.join(". ") || `NWS observation station ${stationKey(feature)}`;
}

function labelsFromRecord(config: Config, feature: NwsStationFeature): string[] {
  const props = feature.properties ?? {};
  const labels = new Set<string>(["nws", "observation-station", `station:${normalized(stationKey(feature), 80) ?? stationKey(feature)}`]);
  const entries: Array<[string, string | number | undefined | null]> = [
    ["provider", props.provider],
    ["sub-provider", props.subProvider],
    ["time-zone", props.timeZone],
    ["forecast-zone", zoneId(props.forecast)],
    ["county-zone", zoneId(props.county)],
    ["fire-weather-zone", zoneId(props.fireWeatherZone)],
    ["elevation-unit", props.elevation?.unitCode],
  ];
  for (const [prefix, value] of entries) {
    const label = normalized(value, 80);
    if (label) labels.add(`${prefix}:${label}`);
  }
  if (config.state) labels.add(`query-state:${normalized(config.state, 32) ?? config.state}`);
  if (config.ids) labels.add("query:ids");
  if (config.provider) labels.add(`query-provider:${normalized(config.provider, 56) ?? config.provider}`);
  return [...labels];
}

function stationUrl(config: Config, feature: NwsStationFeature): string {
  return feature.properties?.["@id"] ?? feature.id ?? `${config.apiUrl}/stations/${encodePart(stationKey(feature))}`;
}

function subjectFromRecord(config: Config, feature: NwsStationFeature, fetchedAt = new Date().toISOString()): Subject {
  const props = feature.properties ?? {};
  return {
    id: stationSubjectId(feature),
    kind: SUBJECT_KIND,
    title: titleFromRecord(feature),
    description: descriptionFromRecord(feature),
    status: statusFromRecord(feature),
    created_at: fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(config, feature),
    assignee: compact(props.provider) ?? "NWS",
    url: stationUrl(config, feature),
    native_status: nativeStatus(feature),
    priority: priorityFromRecord(feature),
    custom: {
      station_identifier: stationKey(feature),
      name: props.name,
      time_zone: props.timeZone,
      provider: props.provider,
      sub_provider: props.subProvider,
      elevation: props.elevation,
      forecast_zone: zoneId(props.forecast),
      county_zone: zoneId(props.county),
      fire_weather_zone: zoneId(props.fireWeatherZone),
      forecast_url: props.forecast,
      county_url: props.county,
      fire_weather_zone_url: props.fireWeatherZone,
      geometry: feature.geometry,
      raw: feature,
    },
  };
}

function idsFromConfig(config: Config): string[] {
  return (config.ids ?? "").split(",").map((id) => id.trim()).filter(Boolean);
}

function statesFromConfig(config: Config): string[] {
  return (config.state ?? "").split(",").map((state) => state.trim().toUpperCase()).filter(Boolean);
}

function matchesConfiguredFilters(config: Config, feature: NwsStationFeature): boolean {
  const props = feature.properties ?? {};
  if (!props.stationIdentifier && !feature.id) return false;
  const ids = idsFromConfig(config).map((id) => id.toUpperCase());
  if (ids.length > 0 && !ids.includes(stationKey(feature).toUpperCase())) return false;
  if (config.provider && props.provider?.toLowerCase() !== config.provider.toLowerCase()) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    stationKey(feature),
    feature.id,
    props.name,
    props.timeZone,
    props.provider,
    props.subProvider,
    props.forecast,
    props.county,
    props.fireWeatherZone,
    zoneId(props.forecast),
    zoneId(props.county),
    zoneId(props.fireWeatherZone),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, feature: NwsStationFeature, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, feature)) return false;
  const subject = subjectFromRecord(config, feature);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class NwsObservationStationsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(pathOrUrl: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = pathOrUrl.startsWith("http") ? new URL(pathOrUrl) : new URL(`${this.config.apiUrl}${pathOrUrl}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/geo+json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`NWS API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<NwsStationFeature[]> {
    const ids = idsFromConfig(this.config);
    if (ids.length > 0) return Promise.all(ids.slice(0, this.config.limit).map((id) => this.get(id)));
    const response = await this.requestJson<NwsStationResponse>("/stations", {
      state: statesFromConfig(this.config).join(",") || undefined,
      limit: this.config.limit,
    });
    return response.features ?? [];
  }

  async get(stationId: string): Promise<NwsStationFeature> {
    const record = await this.requestJson<NwsStationFeature>(`/stations/${encodePart(stationId)}`);
    if (!record.id && !record.properties?.stationIdentifier) throw new Error(`NWS observation station not found: ${stationId}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: NwsObservationStationsClient; config: Config } | null = null;
  const runtime = (): { client: NwsObservationStationsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new NwsObservationStationsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseStationSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["station", "provider:ASOS-HFM", "provider:MesoWest"],
        status_dispatch_hints: [
          { native_status: "station", status: "ready" },
          { native_status: "provider:ASOS-HFM", status: "ready" },
          { native_status: "provider:MesoWest", status: "ready" },
        ],
        custom_fields: [
          "station_identifier",
          "name",
          "time_zone",
          "provider",
          "sub_provider",
          "elevation",
          "forecast_zone",
          "county_zone",
          "fire_weather_zone",
          "forecast_url",
          "county_url",
          "fire_weather_zone_url",
          "geometry",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.get("KJFK");
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  NwsObservationStationsClient,
  descriptionFromRecord,
  idsFromConfig,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseStationSubjectId,
  priorityFromRecord,
  stationKey,
  stationSubjectId,
  stationUrl,
  statesFromConfig,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
  zoneId,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "National Weather Service observation stations subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "NWS_OBSERVATION_STATIONS_API_URL", description: `Optional NWS API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "NWS_OBSERVATION_STATIONS_STATE", description: `Optional comma-separated state or marine area code filter. Defaults to ${DEFAULT_STATE}.`, required: false },
    { name: "NWS_OBSERVATION_STATIONS_IDS", description: "Optional comma-separated observation station identifiers for list calls, for example KJFK,KDCA.", required: false },
    { name: "NWS_OBSERVATION_STATIONS_PROVIDER", description: "Optional local provider filter applied after fetch, for example ASOS-HFM or MesoWest.", required: false },
    { name: "NWS_OBSERVATION_STATIONS_LOCAL_QUERY", description: "Optional local text query applied to station metadata after fetch.", required: false },
    { name: "NWS_OBSERVATION_STATIONS_LIMIT", description: "Optional maximum station count from 1 to 500. Defaults to 100.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
