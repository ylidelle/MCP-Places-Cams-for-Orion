# Version must match the playwright version in package-lock.json —
# the image ships the browsers preinstalled for exactly that release.
FROM mcr.microsoft.com/playwright:v1.59.1-noble

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
# `npm run build` runs the prebuild stamp script first. There is no git in the
# image, so it keeps the stamp already written into src/version.ts before upload.
COPY scripts ./scripts
RUN npm run build

ENV NODE_ENV=production
CMD ["node", "dist/http.js"]
