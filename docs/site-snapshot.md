# Site snapshot, anchor health and API recordings

## Refresh the snapshot

```sh
bun run snapshot                                          # download the module graph
bun run snapshot --recordings ~/Downloads/bxc-recordings-<version>-<time>.json   # also import an API recording export
```

It downloads `https://play.xbox.com/` and every module reachable from it (about 1,400 files, 100 MB) into `snapshot/current/`, which is gitignored. It then prints what changed since the previous snapshot: the site version, modules added or removed (by name, hashes ignored), and hooks whose unmatched anchors changed, followed by matched/unmatched per hook.

The snapshot is untrusted data. Tests only read it as text; never import or run it.

## Anchor health

`bun test` prints matched/unmatched per hook against `snapshot/current/` and fails for any hook with an unmatched anchor. Without a snapshot it prints a reminder and skips.

A hook registers its anchors in `src/modules/play-xbox/hook-anchors.ts`, under the same name it uses in the hook registry: a list of exact substrings or regular expressions that must appear somewhere in `index.html` or the modules for the hook to work.

## API recordings

The script records the gssv responses the interceptors rewrite (login with the server list, cloud and home play, configuration, ICE, wait time), scrubbed of tokens and account identifiers before they are kept in memory. To export them from the browser:

1. Load `https://play.xbox.com/` with the script (see `docs/dev-loader.md`) and do what produces the responses: sign in to streaming, start a cloud or Remote Play stream. Each capture logs `[BxC] recorder // captured <endpoint> <status>`.
2. In DevTools, run `BxRecordings.download()`. The browser saves `bxc-recordings-<version>-<time>.json` to its download folder. If no download appears, run `copy(BxRecordings.json())` and paste into a file.
3. Import it with `bun run snapshot --recordings <file>`. This scrubs again and writes one file per endpoint into `src/modules/play-xbox/recordings/`, replacing the endpoints the export contains.

`bun test` fails if any committed recording contains a token-like value or an account identifier. Check the diff before committing.
