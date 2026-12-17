# Product Hunt launch kit

Images: `thumbnail.png` (240x240), `gallery-1-dashboard.png` and `gallery-2-run.png` (1270x760). Both gallery images use sample data.

- **Name:** runit
- **Website:** https://bruno-de-queiroz.github.io/runit/
- **Source:** https://github.com/bruno-de-queiroz/runit
- **Tagline (60 max):** Your agent tests the ticket in a real browser, on video
- **Topics:** Developer Tools, Artificial Intelligence, Testing, Open Source
- **Description (260 max):** Point your Claude agent at a ticket and a URL. runit confirms the acceptance criteria with you, checks each one in a real browser on a recording, and opens a local dashboard with the verdicts. No credentials, no cloud, free and open source.

## First comment

I built runit because verifying a ticket's acceptance criteria is slow, and the proof ends up as "trust me" in a comment. You give your Claude agent a ticket and a staging URL. It lists the criteria and waits for your yes, then checks each one in a real browser while recording. You get a dashboard where every check is a marker on the clip, with the verdict next to it.

- Run the same ticket as different roles and compare them
- Light, dark or system theme
- Per-client knowledge packs, so the agent knows your product before it clicks
- It holds no credentials: storage and tickets go through the connectors your agent already has, and everything stays on your machine in `~/.runit`

It's a Claude Code plugin, MIT licensed. I'd love to hear which ticket systems and flows you'd try it on.
