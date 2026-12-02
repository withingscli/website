# COPY-TODO

Every concrete command, flag, JSON shape and product claim on this site that
was written before the `withings` CLI was final. Reconcile each one against
the real `withings schema` output (and the README / .goreleaser.yaml), fix
the copy in all listed places, then delete the entry. `index.html` also has
`<!-- COPY-TODO -->` comments at the same spots.

Line numbers were generated on 2026-12-01 and will drift as files are edited;
`grep -n` for the quoted text if a line no longer matches.

Known open question: the site says nothing about a credential-free sandbox or
an env-var token override (both exist in the Oura CLI). Add them if the
Withings CLI ships them.

## 1. Homebrew install command (given by owner; confirm the tap exists and is a formula, not a cask)

- `public/index.html:367`
- `public/index.html:368`
- `public/index.html:605`
- `public/index.html:606`
- `public/llms.txt:17`
- `public/llms-full.txt:21`
- `public/og.svg:14`

## 2. go install path (given by owner; confirm module path)

- `public/index.html:609`
- `public/index.html:610`
- `public/llms.txt:17`
- `public/llms-full.txt:27`

## 3. Version v0.1.0

- `public/index.html:35`
- `public/index.html:363`
- `public/llms.txt:5`
- `public/llms.txt:7`
- `public/llms-full.txt:5`
- `public/llms-full.txt:14`

## 4. Supported platforms: macOS, Linux, Windows (confirm against the release matrix)

- `public/index.html:34`
- `public/index.html:370`
- `public/index.html:603`
- `public/llms.txt:26`
- `public/llms-full.txt:8`

## 5. Claim that release archives are signed (confirm against .goreleaser.yaml, or drop "Signed")

- `public/index.html:603`

## 6. Command name `measures` for Measure Getmeas

- `public/index.html:388`
- `public/index.html:419`
- `public/index.html:429`
- `public/index.html:463`
- `public/index.html:515`
- `public/index.html:640`
- `public/index.html:641`
- `public/llms-full.txt:38`
- `public/llms-full.txt:47`
- `public/llms-full.txt:67`
- `public/llms-full.txt:82`
- `public/llms-full.txt:83`
- `public/llms-full.txt:122`

## 7. Flag `--type` and its values `weight`, `fat_mass`, `systolic`, `diastolic` (comma-separated)

- `public/index.html:388`
- `public/index.html:419`
- `public/index.html:429`
- `public/index.html:515`
- `public/index.html:640`
- `public/index.html:641`
- `public/llms-full.txt:38`
- `public/llms-full.txt:67`
- `public/llms-full.txt:82`
- `public/llms-full.txt:83`
- `public/llms-full.txt:122`

## 8. Global flag `--pretty` for indented JSON

- `public/index.html:388`
- `public/index.html:494`
- `public/index.html:640`
- `public/index.html:641`
- `public/llms-full.txt:38`
- `public/llms-full.txt:67`
- `public/llms-full.txt:95`

## 9. Flag `--start YYYY-MM-DD` on data commands (and implied `--end`)

- `public/index.html:440`
- `public/index.html:441`
- `public/index.html:451`
- `public/llms-full.txt:85`
- `public/llms-full.txt:86`
- `public/llms-full.txt:87`

## 10. Flag `--all`: NDJSON stream with one summary terminator

- `public/index.html:452`
- `public/index.html:513`
- `public/index.html:515`
- `public/llms.txt:21`
- `public/llms-full.txt:88`
- `public/llms-full.txt:98`
- `public/llms-full.txt:119`
- `public/llms-full.txt:122`

## 11. JSON shape of `measures` output: raw Withings `measuregrps` body without the `status`/`body` wrapper, with `more`/`offset`; per-line NDJSON record is one measure group. All values are invented example data

- `public/index.html:390`
- `public/index.html:391`
- `public/index.html:516`
- `public/index.html:517`
- `public/llms-full.txt:69`
- `public/llms-full.txt:70`
- `public/llms-full.txt:123`
- `public/llms-full.txt:124`

## 12. Summary line fields: `type`, `endpoint`, `count`, `ok` (and `ok:false` + embedded error on failure); count 84 is invented

- `public/llms.txt:21`
- `public/llms-full.txt:126`

## 13. Error example: kind `auth`, code 2, reason `token_rejected`, hint text

- `public/index.html:507`
- `public/llms-full.txt:105`

## 14. Exit code enum 0-7 (ok, internal, auth, usage, config, api, network, ratelimit), copied from the Oura CLI. The Oura-only code 8 `subscription` was dropped; confirm the final enum

- `public/index.html:537`
- `public/index.html:538`
- `public/index.html:539`
- `public/index.html:540`
- `public/index.html:541`
- `public/index.html:542`
- `public/index.html:543`
- `public/index.html:544`
- `public/llms-full.txt:110`
- `public/llms-full.txt:111`
- `public/llms-full.txt:112`
- `public/llms-full.txt:113`
- `public/llms-full.txt:114`
- `public/llms-full.txt:115`
- `public/llms-full.txt:116`
- `public/llms-full.txt:117`

## 15. Command name `activity` (Measure v2 Getactivity)

- `public/index.html:451`
- `public/index.html:464`
- `public/llms-full.txt:48`
- `public/llms-full.txt:87`

## 16. Command name `intraday` (Measure v2 Getintradayactivity)

- `public/index.html:465`
- `public/llms-full.txt:49`

## 17. Command name `workouts` (Measure v2 Getworkouts)

- `public/index.html:452`
- `public/index.html:466`
- `public/llms-full.txt:50`
- `public/llms-full.txt:88`

## 18. Command name `sleep-summary` (Sleep v2 Getsummary)

- `public/index.html:440`
- `public/index.html:468`
- `public/llms-full.txt:52`
- `public/llms-full.txt:85`

## 19. Command name `sleep` (Sleep v2 Get)

- `public/index.html:441`
- `public/index.html:467`
- `public/llms-full.txt:51`
- `public/llms-full.txt:86`

## 20. Command name `heart` (Heart v2 List + Get; "full signal for one recording" implies an id argument)

- `public/index.html:430`
- `public/index.html:469`
- `public/llms-full.txt:53`
- `public/llms-full.txt:84`

## 21. Command name `devices` (User v2 Getdevice)

- `public/index.html:470`
- `public/llms-full.txt:54`

## 22. Command name `goals` (User v2 Getgoals)

- `public/index.html:471`
- `public/llms-full.txt:55`

## 23. Command name `notify` and its coverage (Subscribe, List, Get, Revoke); also the claim that webhook management is the only write

- `public/index.html:472`
- `public/llms-full.txt:56`

## 24. `withings schema <command>` scoping

- `public/index.html:500`
- `public/llms.txt:18`
- `public/llms-full.txt:96`

## 25. `withings doctor` exists and checks config, keyring, token, network with per-check hints

- `public/index.html:541`
- `public/index.html:633`
- `public/index.html:636`
- `public/index.html:637`
- `public/llms-full.txt:34`
- `public/llms-full.txt:37`
- `public/llms-full.txt:58`
- `public/llms-full.txt:114`

## 26. `withings auth status` / `logout` subcommands

- `public/llms-full.txt:57`
- `public/llms-full.txt:162`

## 27. Login flow: prompts for client ID + secret, prints the redirect URI to register, opens the browser

- `public/index.html:623`
- `public/llms-full.txt:33`

## 28. Client secret is stored in the keyring alongside tokens; tokens auto-refresh

- `public/index.html:523`
- `public/llms-full.txt:99`
- `public/llms-full.txt:162`

## 29. Keyring backends named: macOS Keychain, Windows Credential Manager, Secret Service

- `public/index.html:523`
- `public/llms-full.txt:99`

## 30. stderr sanitisation wording (ANSI + invisible control characters)

- `public/index.html:527`
- `public/llms-full.txt:100`

## 31. Claude Code MCP registration command

- `public/index.html:565`
- `public/index.html:566`
- `public/llms.txt:19`
- `public/llms-full.txt:138`

## 32. Codex MCP registration command

- `public/index.html:570`
- `public/index.html:571`
- `public/llms.txt:20`
- `public/llms-full.txt:144`

## 33. Generic MCP client JSON config

- `public/index.html:577`
- `public/llms-full.txt:151`

## 34. MCP: one tool per data command, same registry, same error envelope on failure

- `public/index.html:558`
- `public/llms-full.txt:133`

## 35. Descriptions of what each endpoint returns (from Withings API docs, not from the CLI)

- `public/index.html:437`
- `public/index.html:464`
- `public/index.html:466`
- `public/index.html:470`
- `public/index.html:471`
- `public/llms-full.txt:48`
- `public/llms-full.txt:50`
- `public/llms-full.txt:52`
- `public/llms-full.txt:54`
- `public/llms-full.txt:55`

## 36. External URL for the Withings API reference (confirm it resolves)

- `public/index.html:477`
- `public/llms.txt:28`
- `public/llms-full.txt:170`

## 37. Unit decoding note (value x 10^unit): true of the Withings API; confirm the CLI does not normalise units itself

- `public/index.html:396`
- `public/llms-full.txt:77`
