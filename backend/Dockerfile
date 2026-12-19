FROM node:24-bookworm
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --omit=dev -w backend
COPY backend/prisma.config.js backend/prisma.config.js
COPY backend/prisma backend/prisma
RUN npm run db:generate -w backend
COPY backend/src backend/src
COPY shared shared
USER node
WORKDIR /app/backend
EXPOSE 4000
CMD ["node", "src/render-service.js"]
