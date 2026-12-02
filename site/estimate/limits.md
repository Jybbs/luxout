# The Limits of the Estimate

The reading is the model's estimate of how bright it should be at your place right now, never a measurement. Under a clear sky, the curve alone sets the reading and the forecast reports a cloud factor near 1, so the limits below come from clouds, from where you stand, from the night, and from the forecast itself.

## Under Broken Clouds

The forecast can place a cloud in the wrong spot or the wrong quarter-hour, and the reading can then run several times too high or too low until the next step, which [the comparison against a photometer](#against-a-photometer) measures. [The gap a threshold sensor holds](../sensors/thresholds.md#the-gap) keeps that error from switching an automation back and forth.

## Against a Photometer

The task `mise run plugin:backtest` replays the estimator over each minute of 2025 at the [Solar Radiation Research Laboratory's Baseline Measurement System](https://midcdmz.nlr.gov/apps/sitehome.pl?site=BMS) in Golden, Colorado, at 39.74, −105.18. It computes each minute's reading the way the plugin does, from the past forecast of NOAA's HRRR in [Open-Meteo's Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api), since that archive holds no RRFS forecast, the model a live fetch reads. It compares each reading with the station's LI-COR LI-210 photometer over the 433,685 minutes in which the photometer read above zero, and scores the 288,288 of them with the sun at −6° or higher. The data credit is DOE/NLR/ALLIANCE, under the laboratory's [data notice](https://www.nlr.gov/disclaimer.html).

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

## At Your Own Spot

Shade, buildings, and which way a window faces lie outside any forecast, so the reading describes open, level ground at your place.

## At Night

<!-- night-limit -->

Moonlight and light pollution sit outside the model. A clear full moon gives 0.05 to 0.3 lux, per the [Illuminance table of Wikipedia's Lux article](https://en.wikipedia.org/wiki/Lux#Illuminance), while the reading reaches [HomeKit's floor](https://developers.homebridge.io/#/characteristic/CurrentAmbientLightLevel) of 0.0001 lux before astronomical twilight ends.

<!-- /night-limit -->

## An Interpolated Forecast

[Open-Meteo](https://open-meteo.com/en/docs) holds 15-minute forecasts of sunlight only over Central Europe and over the grid of the RRFS model in its [GFS and RRFS documentation](https://open-meteo.com/en/docs/gfs-api), which covers the contiguous United States and the nearby parts of Canada and Mexico. Every other region's 15-minute values, those of Alaska and Hawaii among them, are interpolated from hourly ones. Under an interpolated forecast, a cloud that passes between two hourly values does not change the cloud factor, so the reading follows the clouds less closely there.
