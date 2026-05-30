# animus-subject-nws-observation-stations

National Weather Service observation stations subject backend plugin for Animus.

This plugin reads the official `api.weather.gov` `/stations` and `/stations/{stationId}` endpoints and exposes observation station identifiers, names, providers, time zones, elevation, forecast zones, county zones, fire weather zones, and GeoJSON point geometry as `nws.observation_station` subjects.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-nws-observation-stations
```

## Use

```sh
animus subject list --kind nws.observation_station --limit 5 --json
```

```sh
animus subject get --kind nws.observation_station --id nws.observation_station:KJFK --json
```

## Configuration

- `NWS_OBSERVATION_STATIONS_API_URL`: optional NWS API base URL. Defaults to `https://api.weather.gov`.
- `NWS_OBSERVATION_STATIONS_STATE`: optional comma-separated state or marine area code filter. Defaults to `MD`.
- `NWS_OBSERVATION_STATIONS_IDS`: optional comma-separated observation station identifiers for list calls, for example `KJFK,KDCA`.
- `NWS_OBSERVATION_STATIONS_PROVIDER`: optional local provider filter applied after fetch, for example `ASOS-HFM` or `MesoWest`.
- `NWS_OBSERVATION_STATIONS_LOCAL_QUERY`: optional local text query applied to station metadata after fetch.
- `NWS_OBSERVATION_STATIONS_LIMIT`: optional maximum station count from 1 to 500. Defaults to 100.

## Source

- National Weather Service API documentation: https://www.weather.gov/documentation/services-web-api
- NWS API FAQs: https://weather-gov.github.io/api/general-faqs
- NWS OpenAPI definition: https://api.weather.gov/openapi.json
- NWS stations endpoint: https://api.weather.gov/stations?state=MD&limit=2
- NWS station metadata endpoint: https://api.weather.gov/stations/KJFK
