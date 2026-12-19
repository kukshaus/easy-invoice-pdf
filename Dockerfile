# Built by GitHub Actions (.github/workflows/image.yml), never on the server:
# `next build` needs about 3 GB of memory and has frozen the server.
FROM node:22-bookworm-slim

WORKDIR /app

RUN npm install -g pnpm@10.14.0

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY . .

# Placeholder values only: the real ones are set on the container at run time
RUN cp .env.example .env.local \
  && node_modules/.bin/next build \
  && rm -rf .env.local .next/cache

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
