# Deployment

## Prerequisites

- Node.js 20+
- PostgreSQL with `migrator` schema
- Robokassa merchant account (SEPARATE from admin-ai)
- Max Bot token (platform-api.max.ru)
- Telegram Bot token

## Server Setup

```bash
# Clone repo
cd /opt
sudo git clone git@github.com:Arbak3553/TG-MAX-POST-Transfer.git tg-max-transfer
cd tg-max-transfer

# Install
sudo npm ci
sudo npm run build

# Configure
sudo cp .env.example .env
sudo nano .env  # Fill in all values

# Database
# Run as PostgreSQL superuser:
psql -h 10.200.200.2 -U postgres -f src/db/schema.sql

# Systemd
sudo cp systemd/migrator.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable migrator
sudo systemctl start migrator
```

## Monitoring

```bash
# Service status
sudo systemctl status migrator

# Logs
journalctl -u migrator -f
journalctl -u migrator -n 100

# Health check
curl http://localhost:3020/health
```

## Update

```bash
cd /opt/tg-max-transfer
sudo git pull
sudo npm ci
sudo npm run build
sudo systemctl restart migrator
```
