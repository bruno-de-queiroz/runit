# Product Hunt launch kit

Images: `thumbnail.png` (240x240), `gallery-1-dashboard.png` and `gallery-2-run.png` (1270x760). Both gallery images use sample data.

- **Name:** runit
- **Website:** https://bruno-de-queiroz.github.io/runit/
- **Source:** https://github.com/bruno-de-queiroz/runit
- **Tagline (60 max):** Your agent verifies tickets, your repo holds the knowledge
- **Topics:** Developer Tools, Artificial Intelligence, Testing, Open Source
- **Description (260 max):** Your agent checks a ticket's acceptance criteria in a real browser, on video. What it knows about your product lives in cassettes you keep in your own repo, so company knowledge never leaves the company. No credentials, no cloud. Open source.

## First comment

I built runit because verifying a ticket's acceptance criteria is slow, and the proof ends up as "trust me" in a comment. You give your Claude agent a ticket and a staging URL. It lists the criteria and waits for your yes, then checks each one in a real browser while recording. You get a dashboard where every check is a marker on the clip, with the verdict next to it.

- Run the same ticket as different roles and compare them
- Light, dark or system theme
- Cassettes: what the agent knows about your product (roles, test accounts, quirks, flows) lives in a folder in your own private repo, loaded by host. Company information doesn't need to live outside the company, and runit ships none of it
- It holds no credentials: storage and tickets go through the connectors your agent already has, and everything stays on your machine in `~/.runit`

It's a Claude Code plugin, MIT licensed. I'd love to hear which ticket systems and flows you'd try it on.
