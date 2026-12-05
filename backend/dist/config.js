"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
// 集中管理外部網址與功能旗標
exports.config = {
    jwtSecret: process.env.JWT_SECRET ?? 'dev_secret_change_me',
    // 對外網址（物件分享連結、LINE 通知裡的連結）
    appUrl: process.env.APP_URL ?? 'http://localhost:6021',
};
