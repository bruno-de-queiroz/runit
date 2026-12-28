<p align="center">
  <img src="assets/logo.svg" alt="runit" width="120">
</p>

<h1 align="center">runit</h1>

<p align="center"><b>Acceptance testing your agent runs for you, with video proof.</b><br>
Point it at a ticket and a URL. It checks every criterion in a real browser, records it, and hands you a dashboard.</p>

<p align="center">
  <a href="https://github.com/bruno-de-queiroz/runit/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/bruno-de-queiroz/runit/ci.yml?branch=main&label=CI&labelColor=141517&color=00d68f"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-00d68f?labelColor=141517"></a>
  <img alt="Node 22.18 or newer" src="https://img.shields.io/badge/node-%E2%89%A522.18-00d68f?labelColor=141517">
  <img alt="Claude Code plugin" src="https://img.shields.io/badge/Claude%20Code-plugin-7c3aed?labelColor=141517">
  <img alt="macOS, Linux and WSL2" src="https://img.shields.io/badge/macOS%20%C2%B7%20Linux%20%C2%B7%20WSL2-141517">
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-ff2e63?labelColor=141517">
</p>

<p align="center">
  <img src="assets/dashboard.png" alt="The runit dashboard listing tickets with their pass, fail and blocked counts (sample data)" width="900">
</p>

<p align="center">
  <img src="assets/run.png" alt="A run in the dashboard: the recorded clip with one marker per check, and the criteria with their verdicts (sample data)" width="900">
</p>

## What you get

- **Criteria from the ticket, confirmed by you.** The agent reads the acceptance criteria, lists them, and waits for your yes before it touches the browser.
- **Video as the evidence.** Every criterion is checked in Chrome on a recording. A pass needs a concrete assertion, and each clip is stamped with its markers, model and token usage.
- **A local dashboard.** Tickets, runs, clips that jump to the failing moment, criteria, and a generated summary. Light, dark or system theme.
- **Journeys.** Run the same ticket as different roles, compare them side by side, and replace an earlier run when the setup changes.
- **Cassettes: your company's knowledge stays your company's.** What the agent needs to know about your product (roles, test accounts, quirks, flows) lives in a cassette, a folder you keep in your own private git repo and add as a source. The agent loads the right one by host, so it knows your product before it clicks. Nothing about your company is baked into runit, and nothing is sent anywhere but your own repo.
- **Nothing to trust with secrets.** runit holds no credentials. Storage and ticket access go through the connectors your agent already has, and everything lives in `~/.runit`.

## Feature Comparison

| Tool | Runs in Claude Code/Desktop | Video / Visual Proof | Local Dashboard / Report | Exports to E2E Code |
| --- | --- | --- | --- | --- |
| runit | Yes (Plugin) | Video with check markers | Local web UI | Yes (/runit:eject) |
| [agent-browser](https://agent-browser.dev/) | Yes (Skill) | Video + contact sheets | CLI / artifacts | No |
| [webapp-uat](https://github.com/tsilverberg/webapp-uat) | Yes (Skill) | Screenshots & logs | Markdown report | No |
| [Playwright MCP / Agents](https://testdino.com/blog/ai-test-generation-tools) | Yes (MCP) | Screencast & Trace Viewer | Playwright HTML report | Yes (Native .spec.ts) |
| [AgentQA	CLI compatible](https://github.com/AliSharjeell/AgentQA) | Screenshots & DOM | logs | Desktop GUI + HTML report | No |

### Commercial Platforms (Hosted Equivalents)

If you are open to paid SaaS tools, platforms like Reflect, Mabl, Momentic, Octomind, and QA Wolf offer hosted versions of this workflow—turning tickets or plain-English prompts into browser runs with video evidence, dashboards, and exportable Playwright code.


## Install it with your agent

Paste this into any Claude agent (Claude Code in a terminal, or Claude Desktop's Code tab). The plugin lives at github.com/bruno-de-queiroz/runit.

```text
Install the runit plugin and set it up for me.

1. Add the plugin marketplace and install the plugin:
   claude plugin marketplace add bruno-de-queiroz/runit
   claude plugin install runit@runit
   If you cannot run those commands yourself, tell me to run them in a terminal, then wait.
2. Tell me to restart this session so the plugin loads, then run /runit:setup.
3. /runit:setup must not assume anything. Ask me, one question at a time:
   - where the test evidence should be stored: only on this machine, or a link to the folder it should go to (any storage your agent can reach);
   - where my tickets live: the address of my ticket system, or none.
   Save my answers with the setup command. Do not store passwords, tokens or cookies anywhere: your own connectors hold the access.
4. For each answer, check that you can actually reach that service with the tools you already have (list them, then do one harmless read). If a connector or tool is missing, tell me exactly what to add and how, and check again after I add it.
5. Make sure Node.js 22 or newer, Google Chrome and Playwright's ffmpeg are available. Install what is missing, or tell me what to install.
6. Finish with /runit:doctor and show me its result in plain words.
```

Nothing is chosen for you: storage and ticketing stay unset until setup records your answers, and setup tells you what it still needs.

Updates: `/runit:doctor` looks for a newer release (one `git ls-remote` on the repository, at most once a day; `RUNIT_NO_UPDATE_CHECK=1` turns it off) and the next session start says so. Releases are cut automatically from conventional commits on `main`.

## Use it

- `/runit:play <TICKET-KEY> --env <url>` runs the test: the agent reads the acceptance criteria from the ticket, confirms them with you, checks each in the browser on video, and opens the dashboard with the result. It can also be asked in plain words ("test SC-123 at <url>"). If an earlier run of the same ticket covered the same parameters under a journey of another name, it asks whether the new run takes its place; the same journey simply supersedes it.
- `/runit:eject <TICKET-KEY>` turns the ticket's runs into end-to-end tests in the repository you are in. It follows the repository's own e2e setup (framework, folder, login, locator style); if there is none it wires up Playwright Test. What it learns about the repository is kept in the client's cassette (section "End-to-end tests"), so the next run starts from it. Each passing criterion becomes a test asserting exactly what the run proved, failing ones become known failures, and criteria that were never verified get no test.
- `/runit:dashboard` opens the local dashboard: tickets, runs, clips with their model and token usage, criteria, and the summary. The header button switches between the system, light and dark themes. Data lives in `~/.runit`.

All the commands, by what you do with them (a cassette is one client's knowledge, a run is one recorded test):

| Command | What it does |
| --- | --- |
| `/runit:setup` | Gets runit ready: installs what it needs, and asks where evidence is stored and where tickets live. |
| `/runit:doctor [--env <url>] [--fix]` | Checks this machine and an environment, says how to fix what is not ready, and tells you when a newer runit exists. |
| `/runit:play <TICKET-KEY> --env <url>` | Plays the test: checks each acceptance criterion in the browser on video. |
| `/runit:eject <TICKET-KEY>` | Takes a verified ticket out of runit and into the repository's own end-to-end tests. |
| `/runit:record <url>` | Records a new client into a cassette (`record render <name>` regenerates its `cassette.md`). |
| `/runit:cassette list \| match \| validate \| export` | Lists cassettes, matches one to an environment, validates them, or exports one to share. |
| `/runit:source add \| list \| update \| remove` | Manages the places cassettes come from. |
| `/runit:dashboard [TICKET-KEY]` | Opens the local dashboard. |
| `/runit:import <folder or link>` | Brings a ticket's runs (and restores deleted clips) into the dashboard. |
| `/runit:delete <TICKET-KEY> [--local]` | Lists a ticket's local files and deletes them only after you confirm. |
| `/runit:settings` | Shows or changes storage, tickets, and the background agent's model and budgets. |

## Cassettes

Company information does not need to live outside the company. runit itself is generic and ships no client knowledge: everything specific to your product lives in cassettes that you own, version in your own private repo, share with your team through `source add`, and update by reviewing a diff before applying it. Teaching runit a new client is `/runit:record`, and the result is a folder you commit to your repo, not a setting on someone else's server.

A cassette is one folder per client: `cassette.md` (what the agent must know about the product), `cassette.json` (which hosts it applies to, and the parameters a run needs from the runner, such as a project, a team or a locale) and `flowHelpers.js`. They come from the plugin, `~/.runit/cassettes` and sources you add:

- `/runit:source add <git address | folder>` (https or ssh only; a git source is cloned shallow with hooks, links and submodules off, and pinned to its commit), `list`, `update <name>` (shows what changed, then `--apply <commit>` moves the pin to exactly that reviewed commit), `remove <name>`.
- `/runit:cassette list | match --env <url> | validate [<name>] [--for-share] | export <name> --to <folder>`. Matching looks at the environment's host only; `export` copies into a folder (typically a clone of your shared repo) and never commits or pushes.
- Adding a source is an act of trust: its `cassette.md` is read as instructions and its `flowHelpers.js` runs in the browser tool.
- `/runit:record` records a new client into a cassette: the agent explores the product read only and writes `facts.json` (fixed fields, one-line items); `record render <name>` generates `cassette.md` from it, and `cassette validate` fails when the two differ. A recorded cassette has no `flowHelpers.js` until someone writes one.

`cassettes/_template/` is the starting point for a hand-written one.

## For contributors

`npm ci`, then `npm run typecheck`, `npm run build` and `npm test`. The committed `panel/dist` must match a fresh build, and releases are cut from conventional commits.

## License

[MIT](LICENSE).
