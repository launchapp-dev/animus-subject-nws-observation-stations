import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://api.weather.gov",
  state: "NY",
  limit: 100,
};

const station = {
  id: "https://api.weather.gov/stations/KJFK",
  type: "Feature",
  geometry: { type: "Point", coordinates: [-73.76393, 40.63915] },
  properties: {
    "@id": "https://api.weather.gov/stations/KJFK",
    "@type": "wx:ObservationStation",
    elevation: { unitCode: "wmoUnit:m", value: 3.048 },
    stationIdentifier: "KJFK",
    name: "New York, Kennedy International Airport",
    timeZone: "America/New_York",
    provider: "ASOS-HFM",
    subProvider: "",
    forecast: "https://api.weather.gov/zones/forecast/NYZ178",
    county: "https://api.weather.gov/zones/county/NYC081",
    fireWeatherZone: "https://api.weather.gov/zones/fire/NYZ212",
  },
};

const mesowest = {
  id: "https://api.weather.gov/stations/001MD",
  type: "Feature",
  geometry: { type: "Point", coordinates: [-76.9258, 39.26249] },
  properties: {
    "@id": "https://api.weather.gov/stations/001MD",
    "@type": "wx:ObservationStation",
    elevation: { unitCode: "wmoUnit:m", value: 110.0328 },
    stationIdentifier: "001MD",
    name: "Clarksville 4 NNE",
    timeZone: "America/New_York",
    provider: "MesoWest",
    subProvider: "MD-MESO",
    forecast: "https://api.weather.gov/zones/forecast/MDZ506",
    county: "https://api.weather.gov/zones/county/MDC027",
    fireWeatherZone: "https://api.weather.gov/zones/fire/MDZ506",
  },
};

describe("NWS observation station helpers", () => {
  it("builds and parses ids", () => {
    expect(stationKey(station)).toBe("KJFK");
    expect(stationSubjectId(station)).toBe("nws.observation_station:KJFK");
    expect(parseStationSubjectId("nws.observation_station:KJFK")).toBe("KJFK");
    expect(parseStationSubjectId("kjfk")).toBe("KJFK");
  });

  it("maps station metadata to subjects", () => {
    const subject = subjectFromRecord(config, station, "2026-05-30T00:00:00.000Z");
    expect(subject.id).toBe("nws.observation_station:KJFK");
    expect(subject.kind).toBe("nws.observation_station");
    expect(subject.title).toBe("New York, Kennedy International Airport (KJFK)");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("provider:ASOS-HFM");
    expect(subject.priority).toBe(2);
    expect(subject.assignee).toBe("ASOS-HFM");
    expect(subject.custom?.forecast_zone).toBe("NYZ178");
  });

  it("formats status, text, labels, and priority", () => {
    expect(nativeStatus(station)).toBe("provider:ASOS-HFM");
    expect(statusFromRecord(station)).toBe("ready");
    expect(priorityFromRecord(station)).toBe(2);
    expect(priorityFromRecord(mesowest)).toBe(3);
    expect(titleFromRecord(station)).toContain("Kennedy International Airport");
    expect(descriptionFromRecord(station)).toContain("Forecast zone: NYZ178");
    expect(zoneId(station.properties.county)).toBe("NYC081");
    expect(stationUrl(config, station)).toBe("https://api.weather.gov/stations/KJFK");
    expect(labelsFromRecord(config, station)).toContain("provider:asos-hfm");
    expect(labelsFromRecord(config, station)).toContain("county-zone:nyc081");
  });

  it("filters station metadata", () => {
    expect(idsFromConfig({ ...config, ids: "KJFK,KDCA" })).toEqual(["KJFK", "KDCA"]);
    expect(statesFromConfig({ ...config, state: "ny,nj" })).toEqual(["NY", "NJ"]);
    expect(matchesConfiguredFilters({ ...config, ids: "KJFK" }, station)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, ids: "KDCA" }, station)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, provider: "ASOS-HFM" }, station)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "kennedy" }, station)).toBe(true);
    expect(matchesFilters(config, station, { labels_all: ["nws", "provider:asos-hfm"] })).toBe(true);
    expect(matchesFilters(config, station, { status: ["done"] })).toBe(false);
  });
});
