FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /w
COPY index.html ./
COPY src src
COPY vendor vendor
COPY bake bake
COPY music music
COPY docker/build.mjs ./
ARG STORE=
RUN STORE="$STORE" node build.mjs dist

FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
USER root
RUN apk upgrade --no-cache
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /w/csp.conf /w/big.conf /etc/nginx/
COPY --from=build --chown=root:root /w/dist /srv/site
USER 64101:64101
STOPSIGNAL SIGQUIT
HEALTHCHECK --interval=60s --timeout=3s --start-period=5s --start-interval=1s --retries=3 CMD curl -fs --unix-socket /sock/forest.sock http://forest/healthz || exit 1
ENTRYPOINT ["/bin/sh", "-c", "rm -f /sock/forest.sock; ulimit -d 49152; exec nginx -g 'daemon off;'"]
