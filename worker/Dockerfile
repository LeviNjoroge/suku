FROM node:22-bookworm-slim
# Google Chrome rather than Chromium: it carries the H.264 decoder that phone footage needs.
RUN apt-get update && apt-get install -y --no-install-recommends wget gnupg ca-certificates fonts-liberation \
 && wget -qO- https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/chrome.gpg \
 && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/chrome.list \
 && apt-get update && apt-get install -y --no-install-recommends google-chrome-stable && rm -rf /var/lib/apt/lists/*
WORKDIR /worker
COPY package.json ./
RUN npm install --omit=dev
COPY index.mjs ./
RUN useradd -m suku
USER suku
# Chrome's sandbox needs user namespaces. If your host blocks them, set CHROME_ARGS=--no-sandbox there.
CMD ["node", "index.mjs"]
