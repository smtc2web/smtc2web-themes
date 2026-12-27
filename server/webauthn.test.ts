import assert from 'node:assert/strict';
import { test } from 'node:test';

// Pure — no project imports so this test runs with plain `node --test` (Node ≥22.18).
const utf8 = new TextEncoder();

function b64urlEncode(data: Uint8Array): string {
	let binary = '';
	for (const byte of data) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function b64urlDecode(value: string): Uint8Array {
	const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function concat(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
	return new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
}

/** Minimal CBOR encoder for building test attestation objects and COSE keys. */
function cbor(value: unknown): Uint8Array {
	if (value instanceof Uint8Array) return concat(header(2, value.length), value);
	if (typeof value === 'string') {
		const bytes = utf8.encode(value);
		return concat(header(3, bytes.length), bytes);
	}
	if (typeof value === 'number') return value >= 0 ? header(0, value) : header(1, -1 - value);
	if (value instanceof Map) {
		const parts: Uint8Array[] = [header(5, value.size)];
		for (const [key, item] of value) parts.push(cbor(key), cbor(item));
		return concat(...parts);
	}
	throw new Error('unsupported test CBOR value');
}

function header(major: number, length: number): Uint8Array {
	const base = major << 5;
	if (length < 24) return new Uint8Array([base | length]);
	if (length < 256) return new Uint8Array([base | 24, length]);
	return new Uint8Array([base | 25, length >> 8, length & 0xff]);
}

function u32(value: number): Uint8Array {
	return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

/** Minimal CBOR decoder matching the subset that server/webauthn.ts implements. */
function decodeCbor(bytes: Uint8Array, offset = 0): { value: unknown; next: number } {
	const initial = bytes[offset]!;
	const major = initial >> 5;
	const additional = initial & 0x1f;
	let pos = offset + 1;
	let length: number;
	if (additional < 24) length = additional;
	else if (additional === 24) length = bytes[pos++]!;
	else if (additional === 25) {
		length = (bytes[pos]! << 8) | bytes[pos + 1]!;
		pos += 2;
	} else if (additional === 26) {
		length = ((bytes[pos]! << 24) | (bytes[pos + 1]! << 16) | (bytes[pos + 2]! << 8) | bytes[pos + 3]!) >>> 0;
		pos += 4;
	} else throw new Error('unsupported length');
	switch (major) {
		case 0:
			return { value: length, next: pos };
		case 1:
			return { value: -1 - length, next: pos };
		case 2:
			return { value: bytes.slice(pos, pos + length), next: pos + length };
		case 3:
			return { value: new TextDecoder().decode(bytes.slice(pos, pos + length)), next: pos + length };
		case 4: {
			const items: unknown[] = [];
			for (let i = 0; i < length; i++) {
				const item = decodeCbor(bytes, pos);
				items.push(item.value);
				pos = item.next;
			}
			return { value: items, next: pos };
		}
		case 5: {
			const map = new Map<unknown, unknown>();
			for (let i = 0; i < length; i++) {
				const key = decodeCbor(bytes, pos);
				const value = decodeCbor(bytes, key.next);
				map.set(key.value, value.value);
				pos = value.next;
			}
			return { value: map, next: pos };
		}
		default:
			throw new Error(`unsupported major ${major}`);
	}
}

async function generateKeyPair() {
	const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const raw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
	const x = raw.slice(1, 33);
	const y = raw.slice(33, 65);
	const coseKey = cbor(
		new Map<number, unknown>([
			[1, 2],
			[3, -7],
			[-1, 1],
			[-2, x],
			[-3, y],
		]),
	);
	return { pair, x, y, coseKey };
}

function parseCoseKey(key: Uint8Array) {
	const map = decodeCbor(key).value;
	assert.ok(map instanceof Map);
	const x = map.get(-2);
	const y = map.get(-3);
	assert.ok(x instanceof Uint8Array && y instanceof Uint8Array && x.length === 32 && y.length === 32);
	return { alg: map.get(3), x, y };
}

const RP_ID = 'themes.smtc2web.org';
const ORIGIN = 'https://themes.smtc2web.org';

test('base64url helpers round-trip', () => {
	const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
	const encoded = b64urlEncode(bytes);
	assert.deepEqual(b64urlDecode(encoded), bytes);
	assert.equal(/[+/=]/.test(encoded), false);
});

test('CBOR attestation object round-trips authenticator data and COSE P-256 key', async () => {
	const { x, y, coseKey } = await generateKeyPair();
	const credentialId = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
	const aaguid = new Uint8Array(16);
	const authData = concat(
		await sha256(utf8.encode(RP_ID)),
		new Uint8Array([0x41]), // UP + AT
		u32(0),
		aaguid,
		new Uint8Array([(credentialId.length >> 8) & 0xff, credentialId.length & 0xff]),
		credentialId,
		coseKey,
	);
	const attestationObject = cbor(
		new Map<string, unknown>([
			['fmt', 'none'],
			['authData', authData],
			['attStmt', new Map()],
		]),
	);

	const decoded = decodeCbor(attestationObject).value;
	assert.ok(decoded instanceof Map);
	assert.equal(decoded.get('fmt'), 'none');
	const decodedAuthData = decoded.get('authData');
	assert.ok(decodedAuthData instanceof Uint8Array);
	assert.deepEqual(decodedAuthData.slice(0, 32), await sha256(utf8.encode(RP_ID)));
	assert.equal(decodedAuthData[32], 0x41);
	assert.deepEqual(decodedAuthData.slice(37, 53), aaguid);
	assert.equal((decodedAuthData[53]! << 8) | decodedAuthData[54]!, credentialId.length);
	const idEnd = 55 + credentialId.length;
	assert.deepEqual(decodedAuthData.slice(55, idEnd), credentialId);
	const key = parseCoseKey(decodedAuthData.slice(idEnd));
	assert.equal(key.alg, -7);
	assert.deepEqual(key.x, x);
	assert.deepEqual(key.y, y);
});

test('ES256 assertion signature verification accepts valid signatures and rejects tampering', async () => {
	const { pair, x, y } = await generateKeyPair();
	const imported = await crypto.subtle.importKey(
		'raw',
		concat(new Uint8Array([0x04]), x, y) as BufferSource,
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify'],
	);
	const authData = concat(await sha256(utf8.encode(RP_ID)), new Uint8Array([0x05]), u32(7));
	const clientDataJSON = utf8.encode(JSON.stringify({ type: 'webauthn.get', challenge: 'challenge', origin: ORIGIN }));
	const clientDataHash = await sha256(clientDataJSON);
	const signed = concat(authData, clientDataHash);
	const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, signed));

	const verify = (key: CryptoKey, sig: Uint8Array, data: Uint8Array) =>
		crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig as BufferSource, data as BufferSource);

	assert.equal(await verify(imported, signature, signed), true);
	assert.equal(await verify(imported, signature, signed.slice(0, -1)), false);
	const wrongKey = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	assert.equal(await verify(wrongKey.publicKey, signature, signed), false);
});
