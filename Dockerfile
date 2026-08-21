FROM node:20-alpine

WORKDIR /app

# 安装依赖
COPY package*.json ./
RUN npm install --production

# 复制源码
COPY . .

# 创建数据目录
RUN mkdir -p /app/data

EXPOSE 3000

# 使用环境变量配置，生产环境务必设置 SESSION_SECRET 和 TOTP_ENCRYPTION_KEY
CMD ["node", "server.js"]