FROM node:22 AS build

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci --include=dev

COPY tsconfig.json tsup.config.ts ./
COPY src ./src
RUN npm run build

FROM node:22 AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/dist ./dist

USER node
EXPOSE 5000

CMD ["npm", "start"]