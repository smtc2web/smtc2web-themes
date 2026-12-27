import type {
	PasskeyAssertionOptionsJSON,
	PasskeyCredentialJSON,
	PasskeyRegistrationOptionsJSON,
	PublicKeyCredentialDescriptorJSON,
} from '@/api';

export function passkeySupported(): boolean {
	return typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined' && typeof navigator.credentials !== 'undefined';
}

function base64urlToBuffer(value: string): ArrayBuffer {
	const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes.buffer;
}

function bufferToBase64url(buffer: ArrayBuffer | ArrayBufferView): string {
	const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function toDescriptor(descriptor: PublicKeyCredentialDescriptorJSON): PublicKeyCredentialDescriptor {
	return {
		type: 'public-key',
		id: base64urlToBuffer(descriptor.id),
		transports: descriptor.transports as AuthenticatorTransport[] | undefined,
	};
}

function credentialToJSON(credential: PublicKeyCredential): PasskeyCredentialJSON {
	const response = credential.response as Partial<AuthenticatorAttestationResponse & AuthenticatorAssertionResponse>;
	const json: Record<string, unknown> = {};
	if (response.attestationObject) {
		json.clientDataJSON = bufferToBase64url(response.clientDataJSON!);
		json.attestationObject = bufferToBase64url(response.attestationObject);
		json.transports = typeof response.getTransports === 'function' ? response.getTransports() : [];
	} else {
		json.clientDataJSON = bufferToBase64url(response.clientDataJSON!);
		json.authenticatorData = bufferToBase64url(response.authenticatorData!);
		json.signature = bufferToBase64url(response.signature!);
		if (response.userHandle) json.userHandle = bufferToBase64url(response.userHandle);
	}
	return {
		id: credential.id,
		rawId: bufferToBase64url(credential.rawId),
		type: credential.type,
		response: json,
		clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
	};
}

export async function createPasskeyCredential(options: PasskeyRegistrationOptionsJSON): Promise<PasskeyCredentialJSON> {
	const publicKey: PublicKeyCredentialCreationOptions = {
		challenge: base64urlToBuffer(options.challenge),
		rp: options.rp,
		user: { ...options.user, id: base64urlToBuffer(options.user.id) },
		pubKeyCredParams: options.pubKeyCredParams,
		timeout: options.timeout,
		attestation: options.attestation,
		excludeCredentials: options.excludeCredentials?.map(toDescriptor),
		authenticatorSelection: options.authenticatorSelection,
	};
	const credential = await navigator.credentials.create({ publicKey });
	if (!(credential instanceof PublicKeyCredential)) throw new Error('无法创建通行密钥');
	return credentialToJSON(credential);
}

export async function getPasskeyCredential(options: PasskeyAssertionOptionsJSON): Promise<PasskeyCredentialJSON> {
	const publicKey: PublicKeyCredentialRequestOptions = {
		challenge: base64urlToBuffer(options.challenge),
		rpId: options.rpId,
		timeout: options.timeout,
		userVerification: options.userVerification,
		allowCredentials: options.allowCredentials?.map(toDescriptor),
	};
	const credential = await navigator.credentials.get({ publicKey });
	if (!(credential instanceof PublicKeyCredential)) throw new Error('无法获取通行密钥');
	return credentialToJSON(credential);
}

export type PasskeyErrorKey = 'cancelled' | 'exists' | 'unsupported' | 'security' | 'failed';

export function classifyPasskeyError(error: unknown): PasskeyErrorKey {
	if (error instanceof DOMException) {
		if (error.name === 'NotAllowedError' || error.name === 'AbortError') return 'cancelled';
		if (error.name === 'InvalidStateError') return 'exists';
		if (error.name === 'NotSupportedError') return 'unsupported';
		if (error.name === 'SecurityError') return 'security';
	}
	return 'failed';
}
