FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Cài dependency trước để tận dụng cache khi chỉ sửa code
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

USER node
EXPOSE 3001
CMD ["node", "server.js"]
