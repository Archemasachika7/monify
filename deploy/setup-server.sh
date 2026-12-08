#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 server (Oracle Ampere A1 arm64, or any VPS).
# Run as the default user (ubuntu) with sudo:  bash setup-server.sh
# Afterwards: copy compose.yaml, Caddyfile and .env to /srv/monify and run `docker compose up -d`.
set -euo pipefail

echo "== updates and basic tools"
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get -y upgrade
sudo DEBIAN_FRONTEND=noninteractive apt-get -y install ca-certificates curl ufw fail2ban unattended-upgrades rclone
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== Docker Engine with the compose plugin"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo "== firewall: SSH, HTTP, HTTPS only"
# Oracle images also ship iptables rules that block 80/443; open them there too.
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT || true
sudo sh -c 'command -v netfilter-persistent >/dev/null && netfilter-persistent save' || true
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443
sudo ufw --force enable

echo "== SSH: keys only, no root login"
sudo sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
sudo systemctl reload ssh || sudo systemctl reload sshd

echo "== app folder"
sudo mkdir -p /srv/monify/backups
sudo chown -R "$USER":"$USER" /srv/monify

echo "== nightly backup at 02:30 IST (21:00 UTC)"
( crontab -l 2>/dev/null | grep -v monify-backup ; echo "0 21 * * * /srv/monify/backup.sh >> /srv/monify/backups/backup.log 2>&1 # monify-backup" ) | crontab -

echo
echo "Done. Log out and back in (for the docker group), then:"
echo "  cd /srv/monify && cp .env.production.example .env && nano .env && chmod 600 .env"
echo "  docker compose up -d && docker compose logs -f app"
