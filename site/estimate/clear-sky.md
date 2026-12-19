# The Clear-Sky Curve

The clear-sky curve gives the brightness of a clear sky on level ground, in lux, from the sun's altitude alone, through full daylight and twilight. It is the sun illuminance model of U.S. Naval Observatory Circular 171,[^janiczek1987] which corrects the altitude for the air bending the sun's light and then attenuates that light through the air at that altitude. The plugin writes the circular's equations in TypeScript, and its test suite checks them against the figures the circular prints, among them the cases of its Table A that the suite of the [`skylight`](https://cran.r-project.org/package=skylight) package pins.[^hufkens2023] From −6° through 5° of sun the plugin scales the bridged curve by [a correction measured at one photometer](#the-twilight-correction). The tables show the clear sky before and after that adjustment.

## Levels for a Threshold

A threshold sensor's level is usually set against one of these moments on the curve, each with the decade of [the Lux Scale](../sensors/outside.md#nine-decades-of-lux) it falls in.

<!-- curve-levels -->

| **Moment** | **The Sun's Altitude** | **The Circular's Clear Sky** | **Clear Sky** | **Decade** |
|---|---|---|---|---|
| The end of civil twilight | −6.0° | 2.99 lux | 3.24 lux | [1 to 10 lux](../sensors/outside.md#nine-decades-of-lux) |
| Sunset | −5/6° | 662 lux | 625 lux | [100 to 1,000 lux](../sensors/outside.md#nine-decades-of-lux) |
| A low sun | 10.0° | 11,231 lux | 11,231 lux | [10,000 to 100,000 lux](../sensors/outside.md#nine-decades-of-lux) |

<!-- /curve-levels -->

## The Twilight Bridge

<!-- bridge-words -->

Before the twilight correction, below an altitude of −5/6°, the circular's refraction correction adds nothing, so its refracted altitude steps by about 0.61° there and its lux jumps. The plugin keeps the circular's curve at and below −6°, the end of civil twilight, and at and above −5/6°. Between the two, the logarithm of the lux runs in a straight line against the altitude, from the circular's 2.99 lux to its 662 lux, so the reading climbs through the cutoff without a step. The middle column below includes this bridge.

<!-- /bridge-words -->

![The clear-sky curve, corrected through 5° of sun, from −6° to 12° on a logarithmic lux scale, climbing from 3.24 lux to 625 lux across the washed span up to −5/6° and through that cutoff without a step, then dropping just above 5°](./twilight-bridge.svg)

<!-- bridge-table -->

| **The Sun's Altitude** | **Before Correction** | **Clear Sky** |
|---|---|---|
| −6.0° | 2.99 lux | 3.24 lux |
| −5.0° | 8.51 lux | 9.96 lux |
| −4.0° | 24.2 lux | 32.4 lux |
| −3.0° | 68.8 lux | 95.5 lux |
| −2.0° | 196 lux | 236 lux |
| −1.0° | 556 lux | 542 lux |
| −5/6° | 662 lux | 625 lux |
| 0.0° | 984 lux | 914 lux |
| 5.0° | 4,252 lux | 6,261 lux |
| 10.0° | 11,231 lux | 11,231 lux |

<!-- /bridge-table -->

## The Twilight Correction

Against the photometer of the [Baseline Measurement System](https://midcdmz.nlr.gov/apps/sitehome.pl?site=BMS) at Golden, Colorado, over 2023 to 2025, the bridged curve reads too low from −5° to −2° and from 4° to 5° and too high from −1° to 1° on clear minutes, those under 10% sky cover. The plugin multiplies the curve by e<sup>−c(h)</sup> from −6° through 5° of sun, where c is the median natural logarithm of the curve over the photometer in each 1° band, linear in altitude between the band centers and flat beyond the end ones. The cloud factor and the curve outside that span stay as they are.

<!-- bias-table -->

| **The Sun's Altitude** | **−5.5°** | **−4.5°** | **−3.5°** | **−2.5°** | **−1.5°** | **−0.5°** | **0.5°** | **1.5°** | **2.5°** | **3.5°** | **4.5°** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **c** | −0.080 | −0.235 | −0.347 | −0.310 | −0.070 | +0.120 | +0.029 | −0.063 | −0.158 | −0.259 | −0.387 |

<!-- /bias-table -->

Part of the correction belongs to Golden rather than to the curve, because the station sits at 1,830 m in dry air, and the correction gains little outside the contiguous United States.

[^janiczek1987]: Janiczek and DeYoung. 1987. "Computer Programs for Sun and Moon Illuminance With Contingent Tables and Diagrams." U.S. Naval Observatory, Circular 171. <https://archive.org/details/DTIC_ADA182110>

[^hufkens2023]: Hufkens et al. 2023. "Evaluating the effects of moonlight on the vertical flight profiles of three western palaearctic swifts." *Proceedings of the Royal Society B* 290 (2010): 20230957. <https://doi.org/10.1098/rspb.2023.0957>
