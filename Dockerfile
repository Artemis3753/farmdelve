# ---- Stage 1: build the client. Only the static files vite produces move on to the run stage ----
FROM node:26-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- Stage 2: build the server. tsc and the devDependencies are used here only and then thrown away ----
FROM node:26-slim AS build
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

# ---- Stage 3: run. Only the build output and the packages needed at runtime go in ----
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/server/dist ./dist
COPY --from=client /app/client/dist /app/client/dist
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
