# Runbook: Docker fills the disk (development machine)

`make check` builds the images again on each run. Docker keeps the old images and the build cache. After many runs, the disk is full and the computer stops.

## What the Makefile does

| Command | What it does |
|---|---|
| `make clean-docker` | Removes stopped containers, unused images (with no name) and the build cache above 5 GB. The data volumes (database) stay. |
| `make disk-check` | Stops with an error when the Docker disk has less than 10 GB free. |
| `make check` | Runs `clean-docker` and `disk-check` first. A failed run cannot leave old images for the next run. |

## Check the disk

```bash
df -h /var/lib/docker    # free space on the disk that Docker uses
docker system df         # space for images, containers, volumes and build cache
```

## One time: limit the container logs

A container log can grow with no limit. Put this in `/etc/docker/daemon.json` (sudo), then run `sudo systemctl restart docker`:

```json
{
  "log-driver": "local",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
```

The limit applies to new containers only. Run `make down` and `make up` after the restart.

## When the disk is already full

1. Run `make clean-docker`.
2. Not enough? Run `docker system prune -a`. It removes all images that no container uses. The next `make up` builds them again (it takes some minutes).
3. The computer does not start? Start in recovery mode with a root shell. Run `systemctl start docker`, then do step 2. Do not remove files in `/var/lib/docker` by hand: Docker can lose track of its data.

Do not run `docker volume prune` or `docker system prune --volumes`: it removes the local database.
