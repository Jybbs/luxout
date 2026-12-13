# What *Luxout* Sends

The plugin sends one kind of request, a forecast from [Open-Meteo](https://open-meteo.com/en/docs), and the settings page sends one more, a search, only when you search. Neither carries an API key, and the plugin sends no analytics and no reading of yours anywhere.

## One Request an Hour

<!-- clock-lede -->

The plugin asks [Open-Meteo](https://open-meteo.com/en/docs) for the forecast once an hour, at a minute drawn at random when Homebridge starts, 17 past in the sample install, and retries a failed request as [While Fetches Fail](../estimate/failed-fetches.md#retries) sets out.

<!-- /clock-lede -->

<!-- clock-table -->

| **Tab** | **What the Face Shows** |
|---|---|
| Every hour | One request an hour, at 17 past, a minute drawn at random when Homebridge starts, so 24 requests a day. |
| What it carries | Each request carries the place rounded to two decimals, 42.36, −71.06, which resolves it to about a kilometer, and fetches the sunlight at the ground, its diffuse and direct parts, and the dew point every 15 minutes, from 1 hour before the current step to the step 5 hours and 45 minutes after it. |
| If an hour fails | The 08:17 request fails and is retried at 08:18, 08:20, 08:24, 08:32, and 08:48, each wait twice the last, then nothing more until 09:17, while the reading keeps using the 07:17 forecast. |

<!-- /clock-table -->

Open-Meteo's [terms](https://open-meteo.com/en/terms#privacy) say its free API may collect IP addresses and keeps server logs that may hold the coordinates a request carries, and deletes those logs after 90 days.

## The Fields Each Request Asks For

Each request names four fields under `minutely_15` and no others, beside the `models` name of RRFS's 15-minute model for a place on its grid, and Open-Meteo sends back one value of each field for every 15-minute step.

| **Field** | **What It Holds** | **What the Plugin Uses It For** |
|---|---|---|
| `shortwave_radiation_instant` | The total sunlight on a horizontal surface, in watts per square meter | [The cloud factor](../estimate/cloud-factor.md) and the reading from 20° of sun |
| `diffuse_radiation_instant` | The part of that sunlight the sky scatters, in watts per square meter | The sky's clearness and brightness, which set the lux a watt yields |
| `direct_normal_irradiance_instant` | The sunlight straight from the sun on a surface facing it, in watts per square meter | The sky's clearness and brightness |
| `dew_point_2m` | The dew point 2 m above the ground, in degrees Celsius | The water in the air, which sets the lux a watt yields |

## The Place Each Request Carries

<!-- place-lede -->

Each request carries the place rounded to two decimal places, and one forecast cell already spans about 10 of the areas, each holding the points that round to one pair.

<!-- /place-lede -->

Over the contiguous United States, the request names RRFS's 15-minute model, `ncep_rrfs_conus_15min`, whose cells run 3 km on a side, as Open-Meteo's [GFS and RRFS documentation](https://open-meteo.com/en/docs/gfs-api) lists, so the rounding is held to RRFS's grid and costs the reading nothing a cell could resolve. Open-Meteo refuses that request for a place off the grid, so the first fetch after Homebridge starts sends a second request there that names no model, which Open-Meteo answers from Best Match, and each fetch after that sends the one request alone.

![One forecast cell tiled by the areas that round to each pair of coordinates, with the place and its rounded pair marked](./rounded-place.svg)

<!-- place-table -->

| **Mark** | **Figure** |
|---|---|
| Stored | 42.36, −71.06 |
| Sent | 42.36, −71.06 |
| Rounds to that pair | 1.11 by 0.82 km |
| One forecast cell | 3 km, about 10 areas |

<!-- /place-table -->

## The Search on the Settings Page

The settings page sends the text you search for to [Open-Meteo's geocoding API](https://open-meteo.com/en/docs/geocoding-api) when you submit the search, beside the language the Homebridge UI runs in and a cap on how many places come back. Typing coordinates in by hand sends nothing.

## The One File It Keeps

The plugin keeps the last forecast it fetched in [one file](../estimate/forecast-window.md#the-stored-file) inside the Homebridge storage directory, and writes nowhere else.
