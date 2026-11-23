FROM node:24.21.0-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN cp package-lock.json /tmp/original-lock.json && npm ci --no-audit --no-fund && cmp /tmp/original-lock.json package-lock.json

FROM dependencies AS verification
ARG TRAITTIDE_RUN=local
ARG APP_BASE=/
LABEL org.traittide.run=$TRAITTIDE_RUN
COPY . .
ENV TRAITTIDE_BASE=$APP_BASE
CMD ["sh", "-ec", "npm run verify -- --base \"$TRAITTIDE_BASE\""]

FROM dependencies AS browser-dependencies
RUN npx playwright install --with-deps --only-shell chromium

FROM browser-dependencies AS browser-verification
ARG TRAITTIDE_RUN=local
LABEL org.traittide.run=$TRAITTIDE_RUN
COPY . .
CMD ["npm", "run", "test:browser"]

FROM dependencies AS build
ARG APP_BASE=/
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
RUN npm run build -- --base "$APP_BASE"

FROM node:24.21.0-alpine AS production
ARG TRAITTIDE_RUN=local
ARG APP_BASE=/
LABEL org.traittide.run=$TRAITTIDE_RUN
ENV TRAITTIDE_BASE=$APP_BASE
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY scripts/serve.mjs ./scripts/serve.mjs
USER node
EXPOSE 8080
CMD ["node", "scripts/serve.mjs", "--host", "0.0.0.0", "--port", "8080"]
