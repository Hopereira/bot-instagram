FROM node:20-slim

WORKDIR /app

ENV TZ=America/Sao_Paulo \
    NODE_ENV=production \
    NODE_OPTIONS="--max-old-space-size=256" \
    PUBLISH_TO_INSTAGRAM=false

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY index.js ./
COPY config/oficina.json ./config/oficina.json
COPY data/posts.json ./data/posts.json

RUN chown -R node:node /app
USER node

CMD ["node", "index.js"]
