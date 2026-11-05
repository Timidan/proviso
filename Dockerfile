FROM node:22-slim
# kpass is a Go binary and verifies TLS against the system CA store, which the slim image leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
# kpass pays for token categories through Kite Passport. Pinned to Kite's bundle 110 and checked against its manifest checksum.
RUN node --input-type=module -e "import { createHash } from 'node:crypto'; import { writeFileSync } from 'node:fs'; \
  const b = Buffer.from(await (await fetch('https://cli.gokite.ai/bundle/110/cli/kpass_6.13.1_linux_amd64.tar.gz')).arrayBuffer()); \
  if (createHash('sha256').update(b).digest('hex') !== '021c98c7e36b6882055e1c4825b441e24adfef15fa7d6ed273336f79db08124a') throw new Error('kpass checksum'); \
  writeFileSync('/tmp/kpass.tgz', b);" \
  && tar -xzf /tmp/kpass.tgz -C /usr/local/bin kpass && rm /tmp/kpass.tgz
# Its login, agent key and session live on the data volume so they survive redeploys.
ENV KPASS_HOME=/app/data/kpass KPASS_NO_BROWSER=1 KPASS_NO_UPDATE_CHECK=1 KPASS_AUTO_UPGRADE=0
WORKDIR /app
COPY package.json ./
COPY src src
COPY web web
COPY proofs proofs
# data/ is a volume in production; the server copies seed/ into it on first start.
COPY data seed
ENV PORT=8080
EXPOSE 8080
CMD ["node", "src/server.ts"]
