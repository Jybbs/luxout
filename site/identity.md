# Identity

This page sets out the palette, the faces, the logo, and the words the site is drawn in, each read from the file that declares it, so any one of them can be reused without reading it out of the stylesheet.

## Palette

Each color is set on each ground in the use its contrast there admits under [WCAG 2.2](https://www.w3.org/TR/WCAG22/): text at 4.5:1 or more, a mark at 3:1 or more, and below that a fill beneath an ink edge.

<!-- identity-palette -->

| **Color** | **Hex** | **Token** | **Meaning** | **On Cararra** | **On Near Black** |
|---|---|---|---|---|---|
| Eureka | `#e8c840` | `--luxout-primary` | The clear-sky curve, the sun and rays, the wordmark's glow, and links on the dark ground | Fill at 1.46:1 | Text at 10.58:1 |
| Toronto | `#5069ad` | `--luxout-accent-1` | The estimate the plugin writes, and links on the light ground | Text at 4.69:1 | Mark at 3.29:1 |
| Seacaller | `#4b8488` | `--luxout-accent-2` | Open-Meteo's forecast | Mark at 3.75:1 | Mark at 4.11:1 |
| Ube | `#8a80cb` | `--luxout-accent-3` | The sun's geometry | Mark at 3.08:1 | Text at 5.00:1 |
| Apricot | `#e8876f` | `--luxout-accent-4` | An area, filled and never drawn as a line | Fill at 2.29:1 | Text at 6.73:1 |
| Chambray | `#7db3e0` | `--luxout-accent-5` | A threshold sensor | Fill at 1.98:1 | Text at 7.79:1 |
| Caramel Coating | `#b77610` | `--luxout-warning` | The fallback to the clear-sky curve | Mark at 3.31:1 | Text at 4.65:1 |
| Brick Red | `#c62d42` | `--luxout-critical` | A sensor showing No Response | Text at 4.82:1 | Mark at 3.20:1 |
| Cararra | `#f2f1ee` | `--luxout-ground` | The light ground, and text on the dark ground | Fill at 1.00:1 | Text at 15.41:1 |
| Near Black | `#1a1a1a` | `--luxout-dark` | The dark ground, and text on the light ground | Text at 15.41:1 | Fill at 1.00:1 |

<!-- /identity-palette -->

## Faces

Each face loads from its [Fontsource](https://fontsource.org/) package across the weight and optical-size axes the theme imports, each span as the package declares it.

<!-- identity-faces -->

| **Role** | **Face** | **Weight** | **Optical Size** | **Italic** |
|---|---|---|---|---|
| `--font-base` | Source Serif 4 | 200 to 900 | 8 to 60 | Yes |
| `--font-display` | Bodoni Moda | 400 to 900 | 6 to 96 | Yes |
| `--font-mono` | JetBrains Mono | 100 to 800 | None | No |

<!-- /identity-faces -->

## Logo

The foot of the L curves beneath a half sun. Its three rays sit 30° apart, and the longest points like the needle of a light meter. At 32 and 48 pixels, all three rays show. The 16-pixel form keeps just the needle.

On the front page, the L begins the name, and the sun sets inside the o. The two half suns share a horizon.

<!-- identity-forms -->

| **Form** | **On Cararra** | **On Near Black** |
|---|---|---|
| Title | ![luxout, the title on Cararra](./public/logo/title-light-ground.svg) | ![luxout, the title on Near Black](./public/logo/title-dark-ground.svg) |
| Mark | ![The mark on Cararra](./public/logo/mark-light-ground.svg) | ![The mark on Near Black](./public/logo/mark-dark-ground.svg) |

<!-- /identity-forms -->

<!-- identity-logo -->

| **Part** | **Construction** |
|---|---|
| L | The stem starts with a ball and ends in a wave beneath the half sun |
| Rays | At 16 pixels, only the meter needle remains above the sun |
| On Cararra | The L and the edge around the sun and rays have 15.41:1 contrast. The Eureka fill has 1.46:1 contrast |
| On Near Black | The L has 15.41:1 contrast, and the Eureka sun and rays have 10.58:1 contrast without an edge |

<!-- /identity-logo -->

## Tagline and Byline

The tagline opens the front page, whereas the byline is metadata only, describing the package and every page in its meta description and `og:description` tags, so it takes no face of its own, and the specimen below sets it as body text.

<!-- identity-words -->

| **Line** | **Text** | **Face** | **Where** |
|---|---|---|---|
| Tagline | An outdoor light sensor for Apple Home. | Source Serif 4 italic | The front page’s opening line |
| Byline | A Homebridge light sensor that tells Apple Home how bright it is outside, from the sun's position and Open-Meteo's forecast of sunlight. | None | The package’s description and each page’s meta description and og:description tags |

<!-- /identity-words -->
