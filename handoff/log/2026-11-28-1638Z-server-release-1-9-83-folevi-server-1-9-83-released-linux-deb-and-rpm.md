# Folevi Server 1.9.83 released: Linux .deb and .rpm

- Date: 2026-11-28 16:38 UTC
- Area: server
- Branch: claude/server-release-1.9.83

**Released (owner's OK in this session, 2026-11-28: "Yes, publish"):** Folevi Server 1.9.83, channel beta, built by
the Server packages workflow (run 46154951417) from main at dda39bef. Uploaded with `npx wrangler r2 object put
--remote` to R2 `folevi-updates`:
- `server/1.9.83/folevi-server_1.9.83-1_amd64.deb`, `..._arm64.deb`, `folevi-server-1.9.83-1.x86_64.rpm`,
  `...aarch64.rpm` (unsigned packages, direct download)
- `server/latest.json` listing those four; `unraidPluginUrl`, `installScript` and `dockerImage` are null so the page
  shows "Coming soon" for them.

**Checked:** each hosted file downloaded through https://folevi.com/download/server/1.9.83/ matches the local
SHA-256 (about 290 MB each passes through the folevi.com rewrite); the hosted latest.json is byte-identical to the
local one; https://folevi.com/server links all four. Before upload: the arm64 .deb's server booted fresh in the
Linux VM (spare port, Connect pointed at a dead address) and `folevi.json` said version 1.9.83, needsSetup true;
every package description says Early Beta (PR 209). x86_64 packages were checked by contents only.

**Not released:**
- Synology .spk (x86_64 309 MiB, armv8 306 MiB): built and checked, but Wrangler refuses files over 300 MiB. The
  files are in `~/FoleviServerTest/release-1.9.83/`; the full manifest with them is `latest.json` there. Needs an R2
  S3 API token (multipart upload) from the owner, or the dashboard, or a smaller package.
- QNAP: the old-glibc test segfaults (exit 139) on both chips in the workflow.
- ASUSTOR, TerraMaster, UGREEN, Unraid (never on real hardware), Docker image (no registry), apt/rpm repositories
  (no signing key), install.sh (`get.folevi.com` not decided).
- The DS223 install stays on hold.
