# Deployment

For Windows and Linux development, follow [README](../README.md). Local development uses `compose.dev.yaml`. To build the production targets locally, combine `compose.prod.yaml` and `compose.rehearsal.yaml` and set disposable database configuration plus all three `*_IMAGE` references. Production uses the base Compose file alone.

## 1. Configure GitHub and publish the first release

1. Protect `main` and require the CI check. Limit write and workflow modification permissions to trusted maintainers. Keep the repository and all three container packages private. If packages with the expected names already exist, verify their visibility and grant the repository Actions write access before enabling publication.
2. On eligible plans, create the `production` environment and restrict deployments to `main`. Enable required reviewers and prevent self-review if available. GitHub Pro, Team or Enterprise is required for private repository environments. Required reviewers and wait timers for private repositories depend on the plan. Where independent approval is unavailable, have a second operator review the release before manual dispatch. Where environment secrets are unavailable, use the manual VPS procedure below and keep the deployment SSH key out of repository secrets. [GitHub environment protection and plan limits](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
3. Merge the reviewed changes to `main` when publication is authorized. A successful CI push run on `main` triggers **Release** for that exact commit. To retry publication manually, run **Release** with branch `main` after CI passes for its current commit. GitHub Actions uses its job token to publish.
4. Record the successful Release workflow run ID, commit and `release.json` artifact. The artifact records digest-qualified references to the backend, gateway and migration images. Keep a copy with the release records because the CI artifact expires after 90 days. The full commit tags are for discovery. The deployer pulls by digest. Keep digest versions referenced by the active and previous manifests and retained backups in GHCR.

The image names are `ghcr.io/chrisiiams/friedlwichteln-backend`, `ghcr.io/chrisiiams/friedlwichteln-gateway` and `ghcr.io/chrisiiams/friedlwichteln-migration`. They are Linux amd64 images with source and revision OCI labels. The one-shot migration image runs Prisma as the Node user. The serving image excludes the Prisma CLI chain. [GHCR visibility, permissions and OCI labels](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## 2. Install trusted deployment files on the VPS

Use an existing operator account with interactive sudo. On Ubuntu 24.04, confirm Docker Engine and Compose are running and install `jq`, `curl`, and the usual Bash, coreutils, GNU tar and util-linux tools. Confirm that TCP 80 and 443 are reachable for Caddy and available on this host. Allow UDP 443 if using HTTP/3. Check both DuckDNS A and any AAAA records against the VPS, removing incorrect IPv6 records before requesting certificates. Preserve the existing `friedlwichteln` Compose project name and named PostgreSQL, photo and Caddy volumes.

Copy reviewed deployment files to a staging directory using the operator's usual transfer process. The VPS needs the files below and the secret configuration. Caddy's configuration and the compiled frontend are already inside the gateway image.

```sh
sudo install -d -o root -g root -m 0755 /opt/apps/friedlwichteln /opt/apps/friedlwichteln/ops
sudo install -d -o root -g root -m 0700 /opt/apps/friedlwichteln/docker-auth
sudo install -o root -g root -m 0644 compose.prod.yaml /opt/apps/friedlwichteln/
sudo install -o root -g root -m 0644 ops/{deploy,backup,restore,release-manifest}.sh /opt/apps/friedlwichteln/ops/
sudo install -o root -g root -m 0755 ops/ssh-deploy.sh /usr/local/sbin/friedlwichteln-ssh-deploy
sudo test -e /opt/apps/friedlwichteln/.env ||
  sudo install -o root -g root -m 0600 .env.production.example /opt/apps/friedlwichteln/.env
```

Verify that `/opt/apps`, the deployment tree, its scripts, state, secrets and Docker client configuration are writable only by trusted privileged operators. Review installed files and use the exact same deployment files for rollback. Future infrastructure changes require a separate reviewed installation by the operator.

## 3. Configure credentials

- Generate the database password with `openssl rand -hex 32` in a private terminal. Edit `/opt/apps/friedlwichteln/.env` with `sudoedit`. Set `POSTGRES_PASSWORD` and `DATABASE_URL` using `postgresql://friedlwichteln:<encoded-password>@db:5432/friedlwichteln`. Hex passwords can be inserted directly. For other passwords, put the literal value in the password field and percent-encode reserved characters in the URL password segment. Single-quote values in the Compose env file to protect dollar signs. For an existing volume, the URL must match the existing database credential. Updating the env file alone does not rotate it.
- Generate the optional administrator hash on a trusted workstation with `npm run --silent admin:hash-password`. Paste the resulting hash into a single-quoted `ADMIN_PASSWORD_HASH` value. An empty value disables administration. Keep the env file owner root and mode 0600.
- Create an expiring read-only classic GitHub PAT with `read:packages` using an account that can read the three private packages. In an interactive operator Bash session authenticate the same Docker client used by the deployer. Restrict its credential file to root and rotate the token before expiry. [GHCR token scopes](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

```sh
sudo -v
read -rsp 'GHCR read-only token: ' registry_token; printf '\n'
printf '%s' "$registry_token" |
  sudo -n docker --config /opt/apps/friedlwichteln/docker-auth login ghcr.io -u YOUR_GHCR_ACCOUNT --password-stdin
unset registry_token
sudo chmod 600 /opt/apps/friedlwichteln/docker-auth/config.json
```

Production database and GitHub registry credentials stay on the VPS. The release manifest contains only the source commit and image digests.

## 4. Authorize the optional SSH deployment job

1. Create a dedicated Ed25519 key on a trusted machine for the automation, for example `ssh-keygen -t ed25519 -f friedlwichteln-deploy`. Add only its public key to the existing `ghostkid` authorized keys using an entry in the form below. Leave other keys and the SSH daemon configuration intact. The forced command and restrictions apply only to this key.

   ```text
   restrict,command="/usr/bin/sudo -n /usr/local/sbin/friedlwichteln-ssh-deploy" ssh-ed25519 REPLACE_WITH_PUBLIC_KEY friedlwichteln-deploy
   ```

2. Review `ops/friedlwichteln.sudoers`, then install it root-owned with mode 0440 as `/etc/sudoers.d/friedlwichteln-deploy` and check it with `visudo -c`. Validate the staging file with `visudo -cf` before installation. The rule grants the exact root-owned wrapper with zero arguments. The wrapper uses a fixed working tree and registry credential path and accepts only a manifest over stdin. Docker group membership and general passwordless sudo are unnecessary. Treat the ability to publish a trusted deployable release as privileged.
3. Set the production environment variable `DEPLOY_HOST` to the SSH server hostname or IP (default SSH port 22). Store the private automation key as `DEPLOY_SSH_KEY`. From the VPS console or an already authenticated operator session, obtain the server's actual SSH public host key and fingerprint, for example with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Store the verified matching `hostname ssh-ed25519 BASE64` known_hosts line as `DEPLOY_KNOWN_HOSTS`. Use the same hostname as `DEPLOY_HOST`. Record and reverify legitimate host key rotations out of band.
4. Run **Deploy production** from `main`, provide the successful Release run ID, enter `DEPLOY`, and complete the environment approval when supported. The workflow checks the Release run, artifact checksum, source commit and its CI result before sending the manifest over SSH. GitHub concurrency and the VPS file lock serialize production changes.

For manual deployment, select the same successful Release run and confirm its source commit passed main-branch CI. Download the corresponding artifact, verify its archive SHA-256 against the [artifact API digest](https://docs.github.com/en/rest/actions/artifacts), and securely copy the extracted manifest to the VPS. From the VPS console, run the same wrapper with your existing interactive sudo. Sudo authorization must occur before redirecting the manifest if credentials are needed.

```sh
sudo -v
sudo -n /usr/local/sbin/friedlwichteln-ssh-deploy < release.json
```

## 5. First deployment and updates

The deployer validates the manifest and image labels, checks disk space on the installation and Docker filesystems, and pulls the three release images plus pinned PostgreSQL. It creates a pre-deployment database and photo backup for recorded installations, stops serving, waits for PostgreSQL, runs the one-shot migration and waits for backend and gateway health. It then verifies HTTPS ingress, the SPA at `/admin`, and both API health routes before recording the new active release in `state/current.json` and retaining the previous one in `state/previous.json`. `state/pending.json` marks an interrupted or failed change. The first install has no previous data snapshot. An existing database volume without a release record requires operator investigation and adoption before deploying.

For a new installation, verify DNS and firewall rules before deploying so Caddy can issue a certificate within the smoke-check window. After success, verify DNS from an external network, then check `https://friedlwichteln.duckdns.org/admin`, `/api/health` and `/api/ready`. Confirm that public TCP ports for PostgreSQL and Fastify are closed. Caddy stores certificates in its named data volume. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

For subsequent releases, repeat the GitHub dispatch or manual procedure. Schedule an update window for backup and migrations, and allow at least 5 GiB free on the checked filesystems plus sufficient space for a full backup. Check that backups and the previous images are accessible. Preserve the PostgreSQL, photo and Caddy volumes.

## 6. Failed migration, readiness failure or rollback

On a migration or readiness failure, inspect the root-only operation log indicated by the script. It retains PostgreSQL, stops serving and leaves the pending manifest visible to operators. If the backup or pull fails before maintenance, inspect the actual service state before resuming.

Run the commands below from an operator shell with existing interactive sudo.

```sh
sudo -v
sudo env DOCKER_CONFIG=/opt/apps/friedlwichteln/docker-auth \
  bash /opt/apps/friedlwichteln/ops/deploy.sh rollback
```

An explicit rollback during a pending deployment selects the last successful release. A rollback after a successful deployment selects the previous release. Run it only after confirming the old backend can use the current schema. Rollback swaps serving images and leaves the schema intact.

If a migration failed, inspect the Prisma migration history, the SQL changes actually applied and the restricted log. Resolve the specific Prisma failure under a reviewed recovery plan. After correcting that failure, use the same command with `resume` to retry the pending deployment. For partially applied or incompatible migrations, rehearse a forward repair or restore the pre-deployment backup to a separate project and plan a controlled cutover. Reconcile any post-backup writes before switching traffic. Live data is never automatically replaced and deployment never runs the demo seed or a draw.

## 7. Scheduled backups and recovery

Install the reviewed files in `ops/systemd/` named `friedlwichteln-backup.service` and `.timer` in `/etc/systemd/system`. Run `sudo systemctl daemon-reload`, `sudo systemctl start friedlwichteln-backup.service`, then verify a successful run before enabling the timer with `sudo systemctl enable --now friedlwichteln-backup.timer`. It uses the same deployment lock and stops the application briefly to make a consistent database and photo snapshot. Pause any independent writers as well. Choose a maintenance window appropriate to the family event.

Backups in `/opt/apps/friedlwichteln/backups` include PostgreSQL, photos, the secret deployment environment, Compose configuration, release digests and an integrity manifest. Keep directories at mode 0700 and files at 0600. The archive contains participant data and credentials. Retain at least seven daily and four weekly backups, and keep an encrypted off-server copy. Keep images needed by retained backups available separately from the local Docker cache.

For off-server storage, choose and authorize a destination before creating a restic repository.

1. Install restic and create `/etc/friedlwichteln` with mode 0700. Install the provided `restic.env.example` as `/etc/friedlwichteln/restic.env` with mode 0600. Set the destination?s repository URL and configure any backend credentials using files protected by root. Save a strong random password in the mode-0600 file named by `RESTIC_PASSWORD_FILE` and escrow a copy separately from the VPS.
2. Initialize the repository with `sudo systemd-run --wait --pipe -p EnvironmentFile=/etc/friedlwichteln/restic.env /usr/bin/restic init`. For an existing repository, use `restic snapshots` through the same command instead.
3. Install `friedlwichteln-offsite.conf.example` as `/etc/systemd/system/friedlwichteln-backup.service.d/offsite.conf`, reload systemd, and start the backup service manually. The template uploads completed backups and applies restic retention. Confirm with `restic snapshots`, then use `restic restore SNAPSHOT_ID --target PRIVATE_RESTORE_DIRECTORY` through the same systemd-run command to verify an actual restore. Keep all recovery files private.
4. Verify remote snapshots before deleting expired local backups. Remove only explicitly selected, verified backup directories. Protect Caddy state separately if certificate preservation across host loss is required.

Monitor `systemctl --failed`, `journalctl -u friedlwichteln-backup.service` and the age of the last successful off-server snapshot. Connect service failure and stale-backup alerts to the operator's existing monitoring system. Test alert delivery before opening production traffic. Docker rotates service logs using the Compose local driver. Retain root-only operation logs in `state` according to operator policy, pruning only old `*.log` files after review. Monitor the installation and Docker filesystems with `df -h` and `docker system df`, and alert before available disk falls below 5 GiB plus the estimated backup size.

Periodically restore a trusted local or downloaded backup into a fresh isolated project. The scripts verify SHA-256, restore PostgreSQL in one transaction, restore photos as the backend user, and leave the gateway stopped.

```sh
sudo -i
cd /opt/apps/friedlwichteln
export DOCKER_CONFIG="$PWD/docker-auth"
backup=/opt/apps/friedlwichteln/backups/REPLACE_WITH_TIMESTAMPED_DIRECTORY
project=friedlwichteln-restore-rehearsal
bash ops/restore.sh "$project" "$backup"
source ops/release-manifest.sh
load_release_images "$backup/release.json" ghcr.io/chrisiiams/friedlwichteln
docker compose --env-file "$backup/deployment.env" -p "$project" -f "$backup/compose.prod.yaml" up -d --no-build --wait backend
```

For a legacy WIC-008 archive without a release manifest, use the matching WIC-008 checkout and its restore script in an isolated environment.

Check readiness, event and participant counts, an existing invitation and its assignment and first reveal timestamp, and the referenced photo bytes and permissions. Keep the rehearsal private. Use the same Compose project and arguments to stop it. Confirm the isolated project name and disposable data before removing its volumes. A physical disaster recovery plan should also cover operator credentials and recreation of the VPS prerequisites.
