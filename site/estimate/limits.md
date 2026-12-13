# The Limits of the Estimate

The reading is the model's estimate of how bright it should be at your place right now, never a measurement. Under a clear sky, the curve alone sets the reading and the forecast reports a cloud factor near 1, so the limits below come from clouds, from where you stand, from the night, and from the forecast itself.

## Under Broken Clouds

The forecast can place a cloud in the wrong spot or the wrong quarter-hour, and the reading can then run several times too high or too low until the next step, which [the comparison against a photometer](#against-a-photometer) measures. [The gap a threshold sensor holds](../sensors/thresholds.md#the-gap) keeps that error from switching an automation back and forth.

## Against a Photometer

The task `mise run plugin:backtest` replays the estimator over each minute of 2025 at the [Solar Radiation Research Laboratory's Baseline Measurement System](https://midcdmz.nlr.gov/apps/sitehome.pl?site=BMS) in Golden, Colorado, at 39.74, −105.18. It computes each minute's reading the way the plugin does, from the past forecast of NOAA's HRRR in [Open-Meteo's Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api), since that archive holds no RRFS forecast, the model a live fetch reads over the contiguous United States. [The models below](#which-model-a-fetch-reads) compare the two over the days that do. It compares each reading with the station's LI-COR LI-210 photometer over the 433,685 minutes in which the photometer read above zero, and scores the 288,288 of them with the sun at −6° or higher. The data credit is DOE/NLR/ALLIANCE, under the laboratory's [data notice](https://www.nlr.gov/disclaimer.html).

The bias is the median of the reading over the measured lux, so 1 is unbiased and 0.83 reads 17% low. The error is the median absolute natural logarithm of that ratio, and the last column turns it into the factor the reading is off by in the median minute. The first band starts at −6°, the end of civil twilight, since the photometer's dark offset of about a lux makes a ratio at night measure noise. Each bias appears twice, as the plugin writes it after clamping into [the range HomeKit accepts](https://developers.homebridge.io/#/characteristic/CurrentAmbientLightLevel) and as the estimate stands before the clamp. The error and the factor match to two digits either way.

| **Sun altitude** | **Minutes** | **Bias** | **Bias before the clamp** | **Error** | **Off by a factor of** |
|---|---|---|---|---|---|
| −6° to 5° | 45,002 | 0.83 | 0.83 | 0.31 | 1.37 |
| 5° to 15° | 42,020 | 0.71 | 0.71 | 0.42 | 1.52 |
| 15° to 30° | 76,903 | 0.82 | 0.82 | 0.27 | 1.31 |
| 30° to 60° | 98,965 | 0.93 | 0.93 | 0.18 | 1.19 |
| Above 60° | 25,398 | 0.93 | 1.02 | 0.24 | 1.27 |

| **Total cloud cover** | **Minutes** | **Bias** | **Bias before the clamp** | **Error** | **Off by a factor of** |
|---|---|---|---|---|---|
| 0% to 25% | 61,089 | 0.81 | 0.81 | 0.21 | 1.24 |
| 25% to 50% | 51,629 | 0.90 | 0.91 | 0.13 | 1.14 |
| 50% to 75% | 30,313 | 0.88 | 0.90 | 0.28 | 1.32 |
| 75% to 100% | 107,799 | 1.03 | 1.04 | 0.51 | 1.66 |

With the sun high, the estimate and the photometer both pass 100,000 lux, which HomeKit cannot hold, so clamping the reading lowers the top altitude band's bias from 1.02 to 0.93. Overcast skies carry the most error, a median of 1.66 times too high or too low.

## Which Model a Fetch Reads

A place on the grid of RRFS, which covers the contiguous United States and the nearby parts of Canada and Mexico, reads RRFS's 15-minute model, `ncep_rrfs_conus_15min`, for every field. [Open-Meteo](https://open-meteo.com/en/docs/gfs-api) refuses that request off the grid, so a place in Hawaii, Alaska, or Europe among others reads Best Match, and after the first fetch each hour sends one request. Over the contiguous United States Best Match resolves to NOAA's HRRR, which Open-Meteo lists as ending with the release of RRFSv2.

The task also scores RRFS against HRRR over each minute from 2026-09-27 to 2026-12-10, the days [Open-Meteo's Single Runs API](https://open-meteo.com/en/docs/single-runs-api) serves RRFS for, at the same station. It reads each minute from the run at most 3 hours before it and from the run 3 hours earlier, and a minute counts at a lead only where both models give a reading. The change is RRFS's error less HRRR's on the same minutes, so a negative change favors RRFS, and its standard error comes from a bootstrap over days. The sun stays under about 50° over those days, so the scores hold no band above 60°.

| **Sun altitude** | **Lead** | **Days** | **HRRR error** | **RRFS error** | **Change** | **Standard error** |
|---|---|---|---|---|---|---|
| −6° to 5° | 0 to 3 hours | 69 | 0.3624 | 0.3338 | −0.0286 | 0.0157 |
| −6° to 5° | 3 to 6 hours | 70 | 0.3448 | 0.3385 | −0.0063 | 0.0121 |
| 5° to 15° | 0 to 3 hours | 69 | 0.4399 | 0.4302 | −0.0097 | 0.0105 |
| 5° to 15° | 3 to 6 hours | 70 | 0.4299 | 0.4176 | −0.0123 | 0.0102 |
| 15° to 30° | 0 to 3 hours | 69 | 0.2203 | 0.2188 | −0.0015 | 0.0110 |
| 15° to 30° | 3 to 6 hours | 70 | 0.2125 | 0.2184 | 0.0059 | 0.0139 |
| 30° to 60° | 0 to 3 hours | 51 | 0.1142 | 0.0894 | −0.0248 | 0.0060 |
| 30° to 60° | 3 to 6 hours | 51 | 0.1159 | 0.0937 | −0.0222 | 0.0073 |

| **Total cloud cover** | **Lead** | **Days** | **HRRR error** | **RRFS error** | **Change** | **Standard error** |
|---|---|---|---|---|---|---|
| 0% to 25% | 0 to 3 hours | 53 | 0.1093 | 0.0858 | −0.0235 | 0.0041 |
| 0% to 25% | 3 to 6 hours | 53 | 0.1116 | 0.0880 | −0.0236 | 0.0051 |
| 25% to 50% | 0 to 3 hours | 65 | 0.1412 | 0.1136 | −0.0276 | 0.0073 |
| 25% to 50% | 3 to 6 hours | 66 | 0.1461 | 0.1202 | −0.0260 | 0.0073 |
| 50% to 75% | 0 to 3 hours | 52 | 0.2440 | 0.2380 | −0.0060 | 0.0140 |
| 50% to 75% | 3 to 6 hours | 53 | 0.2364 | 0.2160 | −0.0204 | 0.0210 |
| 75% to 100% | 0 to 3 hours | 48 | 0.4732 | 0.4842 | 0.0109 | 0.0285 |
| 75% to 100% | 3 to 6 hours | 48 | 0.4618 | 0.4789 | 0.0170 | 0.0339 |

RRFS reads closer than HRRR from 30° of sun up and in clear and partly cloudy skies, and no band reads worse by more than its standard error. A step the forecast gives 0 W/m² with the sun at 5° or higher counts as a step below that floor, since no sky leaves the ground with no sunlight, and takes the mean cloud factor of the nearest daylight steps. RRFS gives 0 W/m² at 65 of its 5,304 daylight steps in these days, against 2 of 5,885 for HRRR.

## At Your Own Spot

Shade, buildings, and which way a window faces lie outside any forecast, so the reading describes open, level ground at your place.

## At Night

<!-- night-limit -->

Moonlight and light pollution sit outside the model. A clear full moon gives 0.05 to 0.3 lux, per the [Illuminance table of Wikipedia's Lux article](https://en.wikipedia.org/wiki/Lux#Illuminance), while the reading reaches [HomeKit's floor](https://developers.homebridge.io/#/characteristic/CurrentAmbientLightLevel) of 0.0001 lux before astronomical twilight ends.

<!-- /night-limit -->

## An Interpolated Forecast

[Open-Meteo](https://open-meteo.com/en/docs) holds 15-minute forecasts of sunlight only over Central Europe and over the grid of the RRFS model in its [GFS and RRFS documentation](https://open-meteo.com/en/docs/gfs-api), which covers the contiguous United States and the nearby parts of Canada and Mexico. Every other region's 15-minute values, those of Alaska and Hawaii among them, are interpolated from hourly ones. Under an interpolated forecast, a cloud that passes between two hourly values does not change the cloud factor, so the reading follows the clouds less closely there.
