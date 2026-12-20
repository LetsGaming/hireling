FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY docs/design-system/tokens.css ./docs/design-system/
RUN pnpm install --frozen-lockfile --filter "@hireling/web..." \
 && pnpm --filter "@hireling/web..." run build

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 apps/web/proxy-addresses.sh /docker-entrypoint.d/40-proxy-addresses.sh
COPY --chmod=755 apps/web/design.sh /docker-entrypoint.d/45-design.sh
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
