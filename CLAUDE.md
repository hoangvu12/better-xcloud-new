## Agent skills

### Issue tracker

GitHub Issues on the fork hoangvu12/better-xcloud (never upstream redphx). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Development

- Tests: `bun test`.
- Live checks on play.xbox.com: `bun run dev [--checkout <path>]` serves a fresh build to the Tampermonkey dev loader. See `docs/dev-loader.md`.
- Site snapshot, anchor health and API recordings: `bun run snapshot`. See `docs/site-snapshot.md`.
