FROM node:20-alpine
RUN apk add --no-cache python3 py3-pip ffmpeg ca-certificates
# yt-dlp[default] includes yt-dlp-ejs, the JS challenge solver YouTube
# extraction now requires; the server passes --js-runtimes node.
RUN pip3 install --no-cache-dir --break-system-packages "yt-dlp[default]"
RUN yt-dlp --version && ffmpeg -version | head -1 && node --version
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "src/server.js"]
