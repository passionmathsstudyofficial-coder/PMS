import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIpAddress, parseExternalPdfUrl } from '../src/utils/externalPdf.js';

test('external PDF URL validation accepts public web URLs and rejects unsafe targets', () => {
  assert.equal(parseExternalPdfUrl('https://example.com/paper.pdf').hostname, 'example.com');
  for (const url of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:password@example.com/paper.pdf',
    'http://localhost/paper.pdf',
    'https://127.0.0.1/paper.pdf',
    'https://10.0.0.2/paper.pdf',
    'https://[::1]/paper.pdf',
    'https://example.com:8443/paper.pdf',
  ]) {
    assert.throws(() => parseExternalPdfUrl(url), url);
  }
});

test('public IP checks block private, loopback, and documentation ranges', () => {
  assert.equal(isPublicIpAddress('8.8.8.8'), true);
  assert.equal(isPublicIpAddress('2606:4700:4700::1111'), true);
  for (const address of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.1.1', '203.0.113.1', '::1', 'fd00::1', 'fe80::1']) {
    assert.equal(isPublicIpAddress(address), false, address);
  }
});
