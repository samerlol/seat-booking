FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json jest.config.js ./
COPY src ./src
RUN npm run build

# Has the test files and the dev tools. Used by "npm test".
FROM build AS test
COPY test ./test
CMD ["npm", "test"]

# What the API, the workers and the migrations run.
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/api.js"]
