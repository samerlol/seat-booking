FROM node:24-alpine AS source
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Used by "npm test".
FROM source AS test
# node --test doesn't check types, so do it here. A type error or a lint error then stops the tests from running.
RUN npm run typecheck
RUN npm run lint
CMD ["npm", "test"]

FROM source AS build
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
CMD ["node", "server.js"]
