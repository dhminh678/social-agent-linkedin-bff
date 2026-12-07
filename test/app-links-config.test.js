'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readConfig, parseAppRedirectUri, ANDROID_APP_REDIRECT_URI } = require('../src/config');
const { createApp } = require('../src/app');

const APP_LINK = 'https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback';
const FINGERPRINT = 'AA:7C:6B:5D:C2:24:C4:60:6C:0D:19:7B:30:0E:1F:E8:41:3C:05:DD:50:4B:A7:B6:9F:B1:AD:3F:2C:95:25:D9';

test('cấu hình mặc định và env đều dùng đúng HTTPS App Link của Android', () => {
  assert.equal(ANDROID_APP_REDIRECT_URI, APP_LINK);
  assert.equal(readConfig({}).appRedirectUri, APP_LINK);
  assert.equal(readConfig({ APP_REDIRECT_URI: APP_LINK }).appRedirectUri, APP_LINK);
  assert.equal(parseAppRedirectUri(` ${APP_LINK} `), APP_LINK);
});

test('từ chối env scheme cũ hoặc URI không khớp, không log lại giá trị cấu hình', () => {
  const candidates = [
    'com.lttbdd.socialagent://oauth/linkedin/callback',
    APP_LINK.replace('https://', 'http://'),
    APP_LINK.replace('.onrender.com/', '.onrender.com.attacker.example/'),
    APP_LINK.replace('/oauth/linkedin/app-callback', '/auth/linkedin/callback'),
    `${APP_LINK}?exchange_code=khong-duoc-lo`,
    `${APP_LINK}#khong-duoc-lo`,
    `${APP_LINK}/extra`,
    '',
    ' ',
    null,
  ];
  for (const uri of candidates) {
    assert.throws(() => readConfig({ APP_REDIRECT_URI: uri }), (error) => {
      assert.equal(error.message, 'APP_REDIRECT_URI phải khớp HTTPS App Link của Android (#90)');
      return true;
    });
  }
});

test('createApp cũng từ chối đích ngoài hợp đồng khi được khởi tạo trực tiếp', () => {
  assert.throws(() => createApp({
    config: { clientId: 'fake-client', clientSecret: 'fake-secret', publicUrl: 'https://bff.example', appRedirectUri: 'com.lttbdd.socialagent://oauth/linkedin/callback' },
  }), /APP_REDIRECT_URI/);
});

test('đọc nhiều fingerprint, giữ chứng chỉ đã có và cấu hình proxy Render', () => {
  const other = Array(32).fill('BB').join(':');
  const env = {
    LINKEDIN_MEMBER_CLIENT_ID: 'fake-client',
    LINKEDIN_MEMBER_CLIENT_SECRET: 'fake-secret',
    BFF_PUBLIC_URL: 'https://bff.example',
    ANDROID_APP_LINK_SHA256_FINGERPRINTS: `${FINGERPRINT.toLowerCase()},\n ${other}`,
    RENDER: 'true',
  };
  const before = { ...env };
  const config = readConfig(env);
  assert.deepEqual(config.appLinkSha256Fingerprints, [FINGERPRINT, other]);
  assert.equal(config.clientId, 'fake-client');
  assert.equal(config.clientSecret, 'fake-secret');
  assert.equal(config.publicUrl, 'https://bff.example');
  assert.equal(config.trustedProxyHops, 3);
  assert.deepEqual(env, before);
});

test('fingerprint sai không được đưa ra endpoint xác minh', () => {
  const config = readConfig({
    LINKEDIN_MEMBER_CLIENT_ID: 'fake-client',
    LINKEDIN_MEMBER_CLIENT_SECRET: 'fake-secret',
    BFF_PUBLIC_URL: 'https://bff.example',
    ANDROID_APP_LINK_SHA256_FINGERPRINTS: 'not-a-certificate',
  });
  assert.throws(() => createApp({ config }), /Fingerprint Android App Links không hợp lệ/);
});
