import { b64urlDecode, b64urlEncode } from './bytes';

/**
 * Minimal, dependency-free WebAuthn (FIDO2) verification helpers for Cloudflare Workers.
 * Only alg -7 (ES256 / P-256) is supported, which covers virtually all platform
 * authenticators (Windows Hello, Touch ID, Android, iCloud Keychain, security keys).
 */

export class WebAuthnError extends Error {}

const utf8 = new TextEncoder();

export function sha256(data: Uint8Array): Promise<Uint8Array> {
	return crypto.subtle.digest('SHA-256', data as BufferSource).then((digest) => new Uint8Array(digest));
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	const copy = new Uint8Array(bytes.length);
	copy.set(bytes);
	return copy.buffer;
}

/** Decode a base64url string strictly, throwing WebAuthnError on malformed input. */
export function decodeB64url(value: string): Uint8Array {
	if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new WebAuthnError('invalid base64url');
	try {
		return b64urlDecode(value);
	} catch {
		throw new WebAuthnError('invalid base64url');
	}
}

export interface ClientDataJSON {
	type: string;
	challenge: string;
	origin: string;
	crossOrigin?: boolean;
}

export function parseClientDataJSON(bytes: Uint8Array): ClientDataJSON {
	let data: unknown;
	try {
		data = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		throw new WebAuthnError('clientDataJSON is not valid JSON');
	}
	if (!data || typeof data !== 'object') throw new WebAuthnError('clientDataJSON must be an object');
	const obj = data as Record<string, unknown>;
	if (typeof obj.type !== 'string' || typeof obj.challenge !== 'string' || typeof obj.origin !== 'string') {
		throw new WebAuthnError('clientDataJSON is missing fields');
	}
	return {
		type: obj.type,
		challenge: obj.challenge,
		origin: obj.origin,
		crossOrigin: typeof obj.crossOrigin === 'boolean' ? obj.crossOrigin : undefined,
	};
}

export function verifyClientData(
	clientData: ClientDataJSON,
	expectedType: 'webauthn.create' | 'webauthn.get',
	expectedChallenge: string,
	expectedOrigin: string,
): void {
	if (clientData.type !== expectedType) throw new WebAuthnError('unexpected clientData type');
	// Compare as decoded bytes so padding differences cannot cause false negatives.
	if (b64urlEncode(decodeB64url(clientData.challenge)) !== b64urlEncode(decodeB64url(expectedChallenge))) {
		throw new WebAuthnError('challenge mismatch');
	}
	if (clientData.origin !== expectedOrigin) throw new WebAuthnError('origin mismatch');
	if (clientData.crossOrigin === true) throw new WebAuthnError('cross-origin not allowed');
}

export interface AttestationObject {
	raw: Uint8Array;
	authData: Uint8Array;
	attestationStatement: { fmt: string; attStmt: Record<string, unknown> };
}

/** Parse the CBOR-encoded attestation object returned by `navigator.credentials.create`. */
export function parseAttestationObject(bytes: Uint8Array): AttestationObject {
	const decoded = decodeCbor(bytes);
	if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) || !(decoded instanceof Map)) {
		throw new WebAuthnError('attestationObject is not a CBOR map');
	}
	const fmt = decoded.get('fmt');
	const authData = decoded.get('authData');
	const attStmt = decoded.get('attStmt');
	if (typeof fmt !== 'string' || !(authData instanceof Uint8Array) || !(attStmt instanceof Map)) {
		throw new WebAuthnError('attestationObject is missing fields');
	}
	const statement: Record<string, unknown> = {};
	for (const [key, value] of attStmt) {
		if (typeof key === 'string') statement[key] = value;
	}
	return { raw: bytes, authData, attestationStatement: { fmt, attStmt: statement } };
}

export interface AuthData {
	rpIdHash: Uint8Array;
	flags: number;
	signCount: number;
	attestedCredentialData?: {
		aaguid: Uint8Array;
		credentialId: Uint8Array;
		credentialPublicKey: Uint8Array;
	};
	extensionsRaw?: Uint8Array;
}

export function parseAuthData(bytes: Uint8Array): AuthData {
	if (bytes.length < 37) throw new WebAuthnError('authenticator data too short');
	const rpIdHash = bytes.slice(0, 32);
	const flags = bytes[32]!;
	const signCount = ((bytes[33]! << 24) | (bytes[34]! << 16) | (bytes[35]! << 8) | bytes[36]!) >>> 0;
	const result: AuthData = { rpIdHash, flags, signCount };
	if (flags & 0x40) {
		if (bytes.length < 55) throw new WebAuthnError('attested credential data too short');
		const aaguid = bytes.slice(37, 53);
		const ld = ((bytes[53]! << 8) | bytes[54]!) >>> 0;
		const idStart = 55;
		const idEnd = idStart + ld;
		if (idEnd > bytes.length) throw new WebAuthnError('credential ID truncated');
		const credentialId = bytes.slice(idStart, idEnd);
		const remaining = bytes.subarray(idEnd);
		const keyLength = cborItemLength(remaining);
		if (keyLength <= 0 || keyLength > remaining.length) throw new WebAuthnError('credential public key truncated');
		result.attestedCredentialData = { aaguid, credentialId, credentialPublicKey: bytes.slice(idEnd, idEnd + keyLength) };
	}
	return result;
}

/**
 * Extract the raw uncompressed P-256 public key (x || y) from a COSE_Key.
 * We persist this format and import it with ECDSA/P-256 when verifying assertions.
 */
export function parseCosePublicKey(coseKey: Uint8Array): { alg: number; x: Uint8Array; y: Uint8Array } {
	const map = decodeCbor(coseKey);
	if (!(map instanceof Map)) throw new WebAuthnError('credential public key is not a COSE map');
	const kty = map.get(1);
	const alg = map.get(3);
	const x = map.get(-2);
	const y = map.get(-3);
	if (kty !== 2) throw new WebAuthnError('unsupported key type (only EC2/P-256 is supported)');
	if (alg !== -7) throw new WebAuthnError('unsupported algorithm (only ES256 is supported)');
	if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) {
		throw new WebAuthnError('invalid P-256 public key');
	}
	return { alg, x, y };
}

export function encodePublicKey(x: Uint8Array, y: Uint8Array): string {
	const raw = new Uint8Array(65);
	raw[0] = 0x04;
	raw.set(x, 1);
	raw.set(y, 33);
	return b64urlEncode(raw);
}

export function decodePublicKey(value: string): Uint8Array {
	const raw = decodeB64url(value);
	if (raw.length !== 65 || raw[0] !== 0x04) throw new WebAuthnError('stored public key is invalid');
	return raw;
}

export async function importEs256PublicKey(publicKey: string): Promise<CryptoKey> {
	const raw = decodePublicKey(publicKey);
	return crypto.subtle.importKey(
		'raw',
		toArrayBuffer(raw),
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify'],
	);
}

/**
 * Parse an ASN.1 DER-encoded ECDSA signature (SEQUENCE of INTEGER r, INTEGER s) into
 * raw 32-byte r || s. Returns null when the input is not a valid P-256 DER signature.
 */
export function derToRawSignature(der: Uint8Array): Uint8Array | null {
	if (der.length < 8 || der[0] !== 0x30) return null;
	const seqLen = der[1]!;
	if (seqLen & 0x80) return null; // long-form lengths are never valid for P-256
	if (der.length !== 2 + seqLen) return null;
	let pos = 2;
	const ints: Uint8Array[] = [];
	for (let i = 0; i < 2; i++) {
		if (pos + 2 > der.length || der[pos] !== 0x02) return null;
		const len = der[pos + 1]!;
		if (len === 0 || len > 33) return null;
		const start = pos + 2;
		if (start + len > der.length) return null;
		let value = der.slice(start, start + len);
		pos = start + len;
		// Must be minimal: at most one leading 0x00, and only to clear the sign bit.
		if (value.length > 1 && value[0] === 0 && (value[1]! & 0x80) === 0) return null;
		if (value[0]! & 0x80) return null;
		while (value.length > 1 && value[0] === 0) value = value.slice(1);
		if (value.length > 32) return null;
		const out = new Uint8Array(32);
		out.set(value, 32 - value.length);
		ints.push(out);
	}
	if (pos !== der.length) return null;
	return concatBytes(ints[0]!, ints[1]!);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

/**
 * WebAuthn ES256 signatures are ASN.1 DER (r, s); some runtimes/authenticators emit raw
 * 64-byte r || s. Normalise both to raw r || s, which is what WebCrypto verifies.
 */
export function normaliseEs256Signature(signature: Uint8Array): Uint8Array | null {
	if (signature.length === 64) return signature;
	return derToRawSignature(signature);
}

/** Verify an ES256 (P-256 / SHA-256) signature, accepting DER or raw r || s encoding. */
export async function verifyEs256Signature(publicKey: CryptoKey, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
	const raw = normaliseEs256Signature(signature);
	if (!raw) return false;
	try {
		const result = await crypto.subtle.verify(
			{ name: 'ECDSA', hash: 'SHA-256' },
			publicKey,
			toArrayBuffer(raw),
			toArrayBuffer(data),
		);
		if (result) return true;
		// Some runtimes (workerd) expect DER for ECDSA verify; if the normalised raw form was
		// rejected, also try the original DER encoding before giving up.
		if (signature.length !== 64) {
			return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, toArrayBuffer(signature), toArrayBuffer(data));
		}
		return false;
	} catch {
		return false;
	}
}

export function verifyRpIdHash(rpIdHash: Uint8Array, rpId: string): Promise<boolean> {
	return sha256(utf8.encode(rpId)).then((digest) => {
		if (digest.length !== rpIdHash.length) return false;
		let diff = 0;
		for (let i = 0; i < digest.length; i++) diff |= digest[i]! ^ rpIdHash[i]!;
		return diff === 0;
	});
}

export function parseAuthenticatorTransports(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string' && ['usb', 'nfc', 'ble', 'internal', 'hybrid'].includes(item));
}

/* -------------------------------------------------------------------------- */
/*                                  CBOR                                      */
/* -------------------------------------------------------------------------- */

function cborItemLength(bytes: Uint8Array, offset = 0): number {
	try {
		return readCborItem(bytes, offset).next - offset;
	} catch {
		return -1;
	}
}

function decodeCbor(bytes: Uint8Array): unknown {
	const { value } = readCborItem(bytes, 0);
	return value;
}

function readCborItem(bytes: Uint8Array, offset: number, depth = 0): { value: unknown; next: number } {
	if (depth > 32) throw new WebAuthnError('CBOR nesting too deep');
	if (offset >= bytes.length) throw new WebAuthnError('unexpected end of CBOR data');
	const initial = bytes[offset]!;
	const major = initial >> 5;
	const additional = initial & 0x1f;
	let pos = offset + 1;
	let length: number | bigint;

	if (additional < 24) {
		length = additional;
	} else if (additional === 24) {
		length = readUint(bytes, pos, 1);
		pos += 1;
	} else if (additional === 25) {
		length = readUint(bytes, pos, 2);
		pos += 2;
	} else if (additional === 26) {
		length = readUint(bytes, pos, 4);
		pos += 4;
	} else if (additional === 27) {
		const big = bytes.slice(pos, pos + 8);
		if (big.length !== 8) throw new WebAuthnError('unexpected end of CBOR data');
		const view = new DataView(big.buffer, big.byteOffset, 8);
		length = view.getBigUint64(0, false);
		pos += 8;
	} else {
		throw new WebAuthnError('indefinite-length CBOR is not supported');
	}

	switch (major) {
		case 0:
			return { value: Number(length), next: pos };
		case 1:
			return { value: -1 - Number(length), next: pos };
		case 2: {
			const len = Number(length);
			const end = pos + len;
			if (end > bytes.length) throw new WebAuthnError('unexpected end of CBOR data');
			return { value: bytes.slice(pos, end), next: end };
		}
		case 3: {
			const len = Number(length);
			const end = pos + len;
			if (end > bytes.length) throw new WebAuthnError('unexpected end of CBOR data');
			return { value: new TextDecoder().decode(bytes.slice(pos, end)), next: end };
		}
		case 4: {
			const items: unknown[] = [];
			for (let i = 0; i < Number(length); i++) {
				const item = readCborItem(bytes, pos, depth + 1);
				items.push(item.value);
				pos = item.next;
			}
			return { value: items, next: pos };
		}
		case 5: {
			const map = new Map<unknown, unknown>();
			for (let i = 0; i < Number(length); i++) {
				const key = readCborItem(bytes, pos, depth + 1);
				const value = readCborItem(bytes, key.next, depth + 1);
				map.set(key.value, value.value);
				pos = value.next;
			}
			return { value: map, next: pos };
		}
		case 6: {
			const tagged = readCborItem(bytes, pos, depth + 1);
			return { value: tagged.value, next: tagged.next };
		}
		case 7: {
			if (additional === 20) return { value: false, next: pos };
			if (additional === 21) return { value: true, next: pos };
			if (additional === 22) return { value: null, next: pos };
			if (additional === 23) return { value: undefined, next: pos };
			return { value: null, next: pos };
		}
		default:
			throw new WebAuthnError('unsupported CBOR major type');
	}
}

function readUint(bytes: Uint8Array, offset: number, count: number): number {
	if (offset + count > bytes.length) throw new WebAuthnError('unexpected end of CBOR data');
	let value = 0;
	for (let i = 0; i < count; i++) value = value * 256 + bytes[offset + i]!;
	return value;
}
