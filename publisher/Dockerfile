FROM mysten/walrus-service:testnet-v1.61.0
COPY client_config.yaml /etc/walrus/client_config.yaml
COPY entrypoint.sh /entrypoint.sh
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
