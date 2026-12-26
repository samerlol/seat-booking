FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Has the test files and the dev tools. Used by "npm test".
FROM build AS test
COPY jest.config.js eslint.config.mjs ./
COPY tools ./tools
COPY test ./test
# Jest doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
RUN npm run typecheck
RUN npm run lint
CMD ["npm", "test"]

# The load script. It is not part of the image below. Used by "npm run load".
FROM build AS load
COPY tsconfig.tools.json ./
COPY tools ./tools
RUN npm run build:tools
USER node
CMD ["node", "dist-tools/tools/load/load.js"]

# What the API, the workers and the migrations run.
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/main.api.js"]
