#!/bin/sh
# Walrus testnet publisher for Space Surf. Needs on the service:
#   PUBLISHER_KEYSTORE   base64 Sui key (flag byte + secret), the funding wallet
#   PUBLISHER_ADDRESS    that wallet's address
#   PUBLISHER_JWT_SECRET HS256 secret; callers send WALRUS_PUBLISHER_TOKEN as a Bearer JWT
# A volume at /data keeps the sub-wallets between deploys.
set -e
: "${PUBLISHER_KEYSTORE:?}" "${PUBLISHER_ADDRESS:?}" "${PUBLISHER_JWT_SECRET:?}"
mkdir -p /data/sui /data/sub-wallets
printf '["%s"]\n' "$PUBLISHER_KEYSTORE" > /data/sui/sui.keystore
cat > /data/sui/client.yaml <<YAML
keystore:
  File: /data/sui/sui.keystore
envs:
  - alias: testnet
    rpc: "https://fullnode.testnet.sui.io:443"
    ws: ~
active_env: testnet
active_address: "$PUBLISHER_ADDRESS"
YAML
W=$(command -v walrus || ls /opt/walrus/bin/walrus 2>/dev/null || find / -name walrus -type f -perm -u+x 2>/dev/null | head -1)
exec "$W" publisher \
  --config /etc/walrus/client_config.yaml --context testnet \
  --wallet /data/sui/client.yaml \
  --bind-address "0.0.0.0:${PORT:-31415}" \
  --sub-wallets-dir /data/sub-wallets --n-clients 2 \
  --max-body-size 1024 \
  --jwt-decode-secret "$PUBLISHER_JWT_SECRET" --jwt-algorithm HS256
