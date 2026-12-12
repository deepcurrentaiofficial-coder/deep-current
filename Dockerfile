FROM node:24-slim
WORKDIR /app
COPY server.js package.json* ./
COPY public ./public
RUN mkdir -p data
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
