# The Cloud Factor

The cloud factor is the share of a clear sky's sunlight that reaches the ground, from 0 to 1, and below 5° of sun the reading is the clear-sky curve times that share. Each fetch brings [Open-Meteo](https://open-meteo.com/en/docs)'s forecast of sunlight at the ground in steps of 15 minutes, and each minute takes the factor on the straight line between the two steps around it, so the reading moves every minute, with the sun and along that line.

## The Share the Clouds Let Through

Each 15-minute step divides the forecast's sunlight at the ground by a clear sky's, and the result is the share of a clear sky's light the clouds let through. The forecast's figure is `shortwave_radiation_instant`, the total sunlight on a horizontal surface at the step's time, in watts per square meter. A clear sky's figure comes from the Haurwitz clear-sky model, with the constants Reno, Hansen, and Stein give,[^reno2012] at the same refracted altitude [the clear-sky curve](./clear-sky.md) uses.

<!-- cloud-table -->

| **Step** | **The Forecast** | **A Clear Sky** | **Share** |
|---|---|---|---|
| 06:15 | 0.0 W/m² | 0.0 W/m² | 78%, borrowed |
| 06:30 | 0.0 W/m² | 0.0 W/m² | 78%, borrowed |
| 06:45 | 0.0 W/m² | 0.0 W/m² | 78%, borrowed |
| 07:00 | 0.0 W/m² | 10.2 W/m² | 78%, borrowed |
| 07:15 | 31.0 W/m² | 47.7 W/m² | 78%, borrowed |
| 07:30 | 69.7 W/m² | 93.2 W/m² | 75% |
| 07:45 | 108.3 W/m² | 140.7 W/m² | 77% |
| 08:00 | 149.3 W/m² | 188.4 W/m² | 79% |
| 08:15 | 195.2 W/m² | 235.5 W/m² | 83% |
| 08:30 | 245.0 W/m² | 281.5 W/m² | 87% |
| 08:45 | 295.4 W/m² | 326.0 W/m² | 91% |
| 09:00 | 333.9 W/m² | 368.8 W/m² | 91% |
| 09:15 | 377.5 W/m² | 409.6 W/m² | 92% |
| 09:30 | 399.3 W/m² | 448.3 W/m² | 89% |
| 09:45 | 457.3 W/m² | 484.7 W/m² | 94% |
| 10:00 | 460.4 W/m² | 518.5 W/m² | 89% |
| 10:15 | 516.1 W/m² | 549.6 W/m² | 94% |
| 10:30 | 536.8 W/m² | 577.9 W/m² | 93% |
| 10:45 | 595.2 W/m² | 603.3 W/m² | 99% |
| 11:00 | 608.7 W/m² | 625.5 W/m² | 97% |
| 11:15 | 617.2 W/m² | 644.7 W/m² | 96% |
| 11:30 | 655.0 W/m² | 660.6 W/m² | 99% |
| 11:45 | 676.6 W/m² | 673.1 W/m² | 100% |
| 12:00 | 656.9 W/m² | 682.3 W/m² | 96% |
| 12:15 | 682.4 W/m² | 688.1 W/m² | 99% |
| 12:30 | 634.8 W/m² | 690.4 W/m² | 92% |
| 12:45 | 656.3 W/m² | 689.3 W/m² | 95% |
| 13:00 | 677.7 W/m² | 684.7 W/m² | 99% |

<!-- /cloud-table -->

## A Low Sun

<!-- cloud-floor -->

The ratio means little while the sun sits low, where both figures run close to zero. A step whose sun stands below 5° once refracted takes the mean factor of the 4 nearest daylight steps, those at 5° or above, from 12 hours before it to 4 hours after it, and 1 where none lies in that span, as on a high-latitude winter day whose sun never reaches 5°.

<!-- /cloud-floor -->

## The Efficacy Each Band of Sun Uses

The factor sets how much sunlight reaches the ground, and an efficacy turns each watt of it into lux. From 5° of sun upward the reading takes the forecast's total sunlight times the Perez efficacy of global sunlight,[^perez1990] which the sky's clearness and brightness and the dew point set, so it follows the clouds. Below 5° it takes the clear-sky efficacy that [the clear-sky curve](./clear-sky.md) pairs with the sun's altitude.

The table gives each band's error on the photometer replay over 2025, the median absolute logarithm of the ratio of the reading to the photometer, for the clear-sky efficacy alone and for the reading with the Perez efficacy from 5° upward.

| **Sun Altitude** | **Efficacy Used** | **Clear-Sky Error** | **Perez Error** |
|---|---|---|---|
| -6° to 5° | Clear-sky | 0.22 | 0.22 |
| 5° to 15° | Perez | 0.42 | 0.25 |
| 15° to 30° | Perez | 0.27 | 0.18 |
| 30° to 60° | Perez | 0.18 | 0.15 |
| Above 60° | Perez | 0.24 | 0.25 |

| **Total Cloud Cover** | **Clear-Sky Error** | **Perez Error** |
|---|---|---|
| 0% to 25% | 0.20 | 0.08 |
| 25% to 50% | 0.13 | 0.10 |
| 50% to 75% | 0.28 | 0.25 |
| 75% to 100% | 0.50 | 0.51 |

Above 60° the Perez error is 0.01 higher than the clear-sky error, and no other altitude band's Perez error is higher. In the 75% to 100% cloud quarter the error rises from 0.50 to 0.51 while the bias reads 1.12, so under heavy cloud the Perez reading runs brighter than the photometer, an over-read that the bias column of the [Limits page](./limits.md#against-a-photometer) shows.

## A Power Fitted to the Low Sun

Under a forecast of cloud, the reading below 5° of sun runs darker than the photometer. Raising the share to a power below 1 lifts a cloudy reading and leaves a clear forecast's alone, since a share of 1 stays 1. The replay fitted one power for that band, from 0.2 to 1 in steps of 0.01, on the odd days of 2025 and scored it on the even days, then the reverse.

| **Sun Altitude** | **Scored On** | **Power** | **Error Change** | **Twice Its Standard Error** |
|---|---|---|---|---|
| -6° to 5° | Even days | 0.55 | 0.002 | 0.026 |
| -6° to 5° | Odd days | 0.43 | -0.022 | 0.028 |

The change is the band's median absolute logarithm of the ratio under the power less the error under the share as it is. The reading takes the powers only where the band's error falls by more than twice its standard error in both halves and no cloud quarter's error rises by more than its standard error, and neither half meets that bar, so the reading keeps the share as it is.

The table gives each cloud quarter's error under the share as it is and under the fitted power. The fitted power raises the error by more than its standard error in the 50% to 75% quarter on even days and in the 25% to 50% and 50% to 75% quarters on odd days.

| **Sun Altitude** | **Scored On** | **Total Cloud Cover** | **Current Error** | **Fitted Error** |
|---|---|---|---|---|
| -6° to 5° | Even days | 0% to 25% | 0.115 | 0.111 |
| -6° to 5° | Even days | 25% to 50% | 0.264 | 0.284 |
| -6° to 5° | Even days | 50% to 75% | 0.321 | 0.401 |
| -6° to 5° | Even days | 75% to 100% | 0.456 | 0.431 |
| -6° to 5° | Odd days | 0% to 25% | 0.122 | 0.114 |
| -6° to 5° | Odd days | 25% to 50% | 0.256 | 0.294 |
| -6° to 5° | Odd days | 50% to 75% | 0.444 | 0.506 |
| -6° to 5° | Odd days | 75% to 100% | 0.534 | 0.520 |

The reading keeps the share as it is, so the current errors are the reading's.

## The Ceiling

The share holds at 1, so below 5° of sun the clear-sky curve is the ceiling, and a cloud's bright edge never reads above a clear sky. From 5° up the reading follows the forecast's sunlight, which can pass a clear sky's.

[^reno2012]: Reno, Hansen, and Stein. 2012. "Global Horizontal Irradiance Clear Sky Models: Implementation and Analysis." Sandia National Laboratories, SAND2012-2389. <https://doi.org/10.2172/1039404>

[^perez1990]: Perez et al. 1990. "Modeling daylight availability and irradiance components from direct and global irradiance." *Solar Energy* 44 (5): 271-289. <https://doi.org/10.1016/0038-092X(90)90055-H>
