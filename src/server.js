'use strict';

const http = require('node:http');
const { createApp } = require('./app');
const { readConfig } = require('./config');

let handler;
let config;
try {
  config = readConfig();
  handler = createApp({ config });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const port = Number(process.env.PORT) || 8787;
http.createServer(handler).listen(port, () => {
  console.log(`LinkedIn BFF đang chạy ở cổng ${port} (trustedProxyHops=${config.trustedProxyHops})`);
  if (process.env.RENDER && config.trustedProxyHops === 0) {
    console.warn('Cảnh báo: trustedProxyHops=0 trên Render, mọi người chung một hạn mức tần suất và dễ bị 429 nhầm. Xóa biến TRUSTED_PROXY_HOPS hoặc đặt giá trị đã đo.');
  }
});
