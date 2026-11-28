# Folevi Server package descriptions say Early Beta

- Date: 2026-11-28 13:38 UTC
- Area: server
- Branch: claude/server-early-beta-description

PR 201 labeled Folevi Server "Early Beta" (owner, 2026-11-28) but missed `FOLEVI_DESCRIPTION` in
`packaging/lib/common.sh`, which fills the Synology, QNAP and TerraMaster descriptions, and the Docker image label.
Both now say "(Early Beta)". Found while checking the 1.9.82 release build (run 46142915794): its .spk INFO still
said "(Beta)". The packages are rebuilt from main after this lands, before anything is published.
