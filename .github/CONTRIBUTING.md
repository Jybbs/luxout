# Contributing

This guide takes a contributor on macOS or Linux from a fresh clone of *Luxout* through its checks to an issue and a pull request, each opened from its template. [mise](https://mise.jdx.dev) installs each tool the repository pins, and Bun installs the packages `bun.lock` records.

## A Fresh Clone

Install mise and activate it in your shell, following its [getting-started guide](https://mise.jdx.dev/getting-started.html#activate-mise), and then run the block below from the directory that will hold the clone:

```sh
git clone https://github.com/Jybbs/luxout.git
mise trust luxout
mise -C luxout install
cd luxout
bun --no-orphans install --frozen-lockfile --ignore-scripts
mise doctor project
```

As soon as `cd` runs, mise puts the `.mise/bin` wrappers on the path beside the releases `.mise/config.toml` pins, even when the block is pasted whole. The `bun` on the next line is therefore the pinned release, and it installs the packages alone, running no script `package.json` declares, so `dist/` comes only from `mise run build`. Once it has filled `node_modules/`, each program a task runs from the package's dependencies (*`tsc` and `vitest` among them*) runs by name through its wrapper. `mise doctor project` then runs the readiness checks `.mise/config.toml` declares under `[doctor.checks]`, reporting each that fails beside the command that fixes it. They confirm that every pinned tool is installed and that Bash, Git 2.35 or later, and tar are on the path, since the suites start each of the three and mise pins no release of them. `mise run check` and `mise run ci` each open on the same checks.

## Checking a Change

Worktrees share Bun’s global download cache and install their own `node_modules/` from frozen lockfiles. CI warms the root and each Homebridge fixture on separate runners so each cache contains only the downloads for its lockfile. Cache keys include the runner platform and Bun version.

`hk check --all` runs the same three tasks as the Format, TOML, and Workflows rows in CI. `mise run repo:lint:format` checks the layout of tracked TypeScript and CSS files with `oxfmt` and lists the files that differ without rewriting them; `oxfmt --config .mise/oxfmt.json <path>` rewrites a file in place. `mise run repo:lint:toml` checks the syntax and formatting of tracked TOML files with `taplo` and shows a diff without rewriting the files; `taplo fmt <path>`, given the `-o` options that `.mise/tasks/repo/lint/toml` passes, rewrites a file in place. Align consecutive keys at the equals sign, and separate multiline values from the preceding group with a blank line. `mise run repo:lint:workflows` runs actionlint and zizmor.

Every ready pull request runs the repository checks, including the advisory check for every lockfile. CI selects the plugin and site jobs from the changes since the merge base. Shared inputs, unknown paths, and manual runs select both suites. The plugin suite exercises `site:affected`, `site:cover`, and `site:test`, so changes to those tasks or their shared test setup run both suites. Only the Warm workflow on `main` saves caches. Release, draft, and deploy jobs use fresh tools.

`mise run check` runs `mise doctor project`, then `mise run lockfile`, which fails on a pin `.mise/mise.lock` does not record and on a locked version nothing in `.mise/` declares any longer, reading only the checkout, and the plugin's and the site's type and lint checks beside `mise run survey`, which audits the cross-config pins, every task, the workflows, and every TypeScript line's length. It then runs the tests Vitest selects as affected by the branch's changes since its merge base with `origin/main`, else with a local `main`, running every test where neither exists, through `mise run affected` for the plugin and `mise run site:affected` for the site, and it is the check to run before each commit. `mise run ci` runs `mise doctor project` and then every check a pull request runs in CI, on the release of Node `.mise/config.toml` pins, carrying each check to its end where another fails and finishing on the list of each that failed. CI runs the plugin's suite again on the oldest releases of Node 22 and 24 that `engines` in `package.json` admits, and `mise run plugin:test:22` and `mise run plugin:test:24` run those suites locally once `mise install --include-task-tools` has installed both releases. After an edit to any `package.json` or to `.mise/config.toml`, run `mise run relock` to re-resolve each lockfile against its manifest, since `mise run ci` fails on a lockfile that no longer matches its manifest. Each `bunfig.toml` below the root, and `mise run relock` for the root, holds new packages to a three-day release window, and `mise run lock:audit` fails on an advisory against a pinned tool or a locked package, with `AUDIT_IGNORE` in `.mise/config.toml` setting one aside while its advisory names no patched release. `AUDIT_ACCEPT` there sets one advisory aside for one package in one lockfile, even where a patched release exists, through an entry holding the GHSA ID, the package, the lockfile’s folder, an optional UTC expiry in the form `expires=YYYY-MM-DDTHH:MM:SSZ`, and the reason, and `mise run lock:audit` fails on an entry that is past its expiry, carries a malformed expiry, or matches no advisory. `mise run lift` lists each pin behind its newest release as a table, and `mise run lift --try --write` writes the lift in place and relocks once `mise run ci` passes on it in a scratch clone. `mise tasks` lists every task with its description.

## Running Homebridge Locally

`mise run plugin:run` builds the plugin and starts Homebridge with the Homebridge UI beside it, loading *Luxout* from the checkout rather than from a global install. The test config at `tests/plugin/homebridge/config.json` holds a bridge, the UI's block, and a `Luxout` block at Boston's coordinates with one threshold sensor, Dark Outside, beside an entry named Dusk whose equal levels fail validation, and the first run copies it into a storage directory under `.cache/homebridge/`. Every later run starts from that storage, so the bridge's pairing, the accessories Homebridge caches, and the forecast window the plugin stores carry over, while nothing Homebridge writes reaches the tracked tree. Each run also installs the Homebridge UI into `.cache/homebridge/` from the `package.json` and `bun.lock` beside the test config, a step that changes nothing once the install matches the lockfile. Every other install skips install scripts through the `NPM_CONFIG_IGNORE_SCRIPTS` that `.mise/config.toml` sets, whereas this task unsets it, so the install runs the script of `@homebridge/node-pty-prebuilt-multiarch`, which fetches the binary the UI's terminal needs on macOS.

Open `http://localhost:8581` once the log shows the UI listening, create the UI's account in the setup wizard it opens on, and add the bridge in the Home app with the setup code the UI shows. Homebridge logs at debug level and keeps the accessories it cached when the plugin throws as it loads, so a load failure leaves the sensors' rooms and automations in the Home app as they were. A build that fails to compile stops the task before Homebridge starts. `mise run plugin:watch` runs the same bridge and restarts it each time a source `plugin:build` declares changes.

`mise run plugin:backtest` replays the estimator over a year of minutes from the NLR Baseline Measurement System in Golden, Colorado, reading each minute from the past forecast of NOAA's HRRR in Open-Meteo's Historical Forecast API, and prints the median ratio and the median absolute log ratio to the photometer's lux per band of sun altitude and per quarter of total cloud cover, for the clear-sky efficacy, corrected from −6° to 5° of sun, and for the Perez efficacy from 5° of sun, with whether the Perez reading's error rises in any altitude band by more than its standard error. It then fits a power of the cloud factor below 5° of sun on the odd days, scores it on the even days and the reverse, and says whether the fitted powers replace the current cloud factor. It ends on the scores of NOAA's RRFS against HRRR, each read from the runs of Open-Meteo's Single Runs API over the days from 2026-09-27 to 2026-12-10, per band of sun altitude and quarter of total cloud cover at each lead, with the difference between the models paired on the same minutes and its standard error from a bootstrap over days. `--from` and `--to` set the first and last day, `--runs-from` and `--runs-to` set the first and last day of that comparison, and `--cache` names the folder that keeps each day and run read, `.cache/backtest` by default, so a rerun downloads nothing. The first run downloads a year of minutes, one request per day, and the runs of both models, one request per run.

## Releasing

The repository holds one draft release for the next version, whose notes fill in as pull requests land. Each push to `main` runs `🔆 Draft`, which also runs by hand from `main` through `workflow_dispatch`, and reads the `version` in `package.json`. Where no release carries that version, the workflow creates the draft with [generated notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes), grouped by the categories in `.github/release.yml`. Where only the draft carries it, the workflow writes the notes GitHub generates now onto the draft, and where a published release already carries it, the run fails with an annotation naming `mise run bump`, so no change lands under a version already released. Each draft records `main` as the place its tag is written, so publishing one by hand tags the commit `main` holds at that moment. `.github/settings.toml` turns on [immutable releases](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases), so a published release's tag and files never change.

### Running a Release

`mise release` takes the draft through to the next one. Run it from a checkout at the head of `main` with no uncommitted change to a tracked file, with `gh` signed in to an account that administers the repository, since GitHub shows some of the settings it checks to no other. It runs in this order, and a rerun after any stop reads from GitHub what an earlier run finished, so it repeats no write:

1. Check the draft, the version, the checkout, the workflow runs on the commit, `🔆 Draft` among them, open Dependabot alerts, the packed tarball, GitHub's live settings against the ones the repository declares, and the open items in the milestone of a minor's first release
2. Show the draft's notes, and publish the draft at the checked commit once the notes and the commit are approved
3. Read the tag back, then take two confirming steps, meaning the Release workflow passes, and npm serves the version, which installs into a fresh directory and loads
4. Close a minor's milestone
5. Number the next release by filing its issue, assigned to the person running the task, opening the pull request that closes it with the bump alone, and turning on auto-merge for that pull request, so it merges once its required checks pass and `🔆 Draft` opens the next draft

### Questions at a Terminal

Where `main` still names the version being released and no `--next` is given, the run first asks what the next version will be, offering the next patch, or the version an open issue already numbers, which Enter takes. It later asks `Approve these notes? [y/N]` and then whether to publish the version at its commit, and any answer other than `y` or `yes` stops the run there. After a yes to publishing, the same run makes every later write without asking again. A rerun that finds the release already published asks once before it closes a milestone that is still open, unless `--publish` names the published commit and, where items move, `--approve-notes` carries the digest of the notes and those items. Where `--publish` names the commit of an earlier release and no released milestone is open, the run finishes that release. While a milestone is still to close, `--publish` naming any other commit stops the run.

A confirming step that has to wait watches the workflow run it waits on, and asks `Look again?` where it still waits with no run left to watch.

Without a terminal, or under `--json`, the run asks no question. It stops where an approval is due and names the arguments that give it, `--approve-notes <digest>` for the notes it showed and `--publish <commit>` for the commit.

### Flags

- `--next <version>` gives the next version, above the one being released, in place of the question. With neither the flag nor a terminal to ask at, the release finishes with the bump still owed, and `mise release --next <version>` pays it
- `--dry-run` rehearses, running the checks, showing the notes, checking what it can of each later write, asking nothing, and sending nothing
- `--defer-open` releases over open items in the milestone, which move after publishing to the next minor's milestone where one is open, and out of every milestone otherwise
- `--json` writes each step to standard output as a line of [JSON](https://jsonlines.org/), with all other output on standard error
- `--no-wait` stops at once where the run would wait on a workflow or on npm

### Exit Codes

| **Code** | **Meaning** |
|---|---|
| `0` | Done. A bump may still be owed where no next version was given, and the last line says so |
| `1` | An error |
| `2` | Bad usage |
| `10` | Blocked, by a check or by something a person has to set right |
| `11` | Awaiting approval, a no at a terminal included |
| `12` | `main` moved, so run again and approve the new commit |
| `13` | The release is out, and a later step failed or `--next` was refused |
| `75` | Waiting on GitHub, npm, or another run in the same checkout, or a rehearsal that passed |

`mise run bump` numbers the next release by itself, moving `version` in `package.json` to the next minor release, to the next patch or major under `--patch` or `--major`, or to an exact version above the present one (*`mise run bump 0.2.1`*), making no commit or tag.

## Opening an Issue

Open a new issue from the Spec template and fill it in as its comments ask.

## Opening a Pull Request

Cut a branch from `main`, push it to the repository or to your fork of it, and open a pull request against `main` from the template, whose first comment gives the title and the fields to copy from the issue the pull request closes. The checks on a pull request from a fork run once a maintainer approves them. The ruleset protecting `main` requires `✨ Reading`, the check that passes only once every other check has passed. The merge squashes the branch into one commit on `main` under the pull request's title.
