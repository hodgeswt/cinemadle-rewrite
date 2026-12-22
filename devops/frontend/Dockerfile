FROM denoland/deno:alpine AS base
WORKDIR /app

# Install dependencies separately for better layer caching
FROM base AS deps
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN deno install

FROM deps AS builder
WORKDIR /app/frontend
COPY frontend/ ./

ARG VITE_API_ENDPOINT="http://localhost:5000"
ENV VITE_API_ENDPOINT=${VITE_API_ENDPOINT}
ARG VITE_APPLICATION_NAME="cinemadle-frontend"
ENV VITE_APPLICATION_NAME=${VITE_APPLICATION_NAME}
ARG VITE_APPLICATION_VERSION="vUNKNOWN"
ENV VITE_APPLICATION_VERSION=${VITE_APPLICATION_VERSION}
ARG VITE_PROD=true
ENV VITE_PROD=${VITE_PROD}

RUN echo "API ENDPOINT IS: $VITE_API_ENDPOINT"
RUN echo "VITE_API_ENDPOINT=$VITE_API_ENDPOINT" > .env

RUN echo "APPLICATION NAME IS: $VITE_APPLICATION_NAME"
RUN echo "VITE_APPLICATION_NAME=$VITE_APPLICATION_NAME" > .env

RUN echo "APPLICATION VERSION IS: $VITE_APPLICATION_VERSION"
RUN echo "VITE_APPLICATION_VERSION=$VITE_APPLICATION_VERSION" > .env

RUN echo "VITE_PROD IS: $VITE_PROD"
RUN echo "VITE_PROD=$VITE_PROD" > .env

RUN deno task build

FROM nginx:1.27-alpine
WORKDIR /usr/share/nginx/html
COPY --from=builder /app/frontend/build ./
COPY devops/frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
