FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --workspace backend --omit=dev
COPY backend ./backend
COPY shared ./shared
RUN npm run db:generate
USER node
EXPOSE 4000
CMD ["npm", "run", "start", "-w", "backend"]
