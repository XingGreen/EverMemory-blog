export type AdminErrorCode =
	| "unauthorized"
	| "forbidden"
	| "not_found"
	| "conflict"
	| "validation"
	| "rate_limited"
	| "network"
	| "unknown";

/** Error thrown by the client data layer; carries a stable code and HTTP status. */
export class AdminError extends Error {
	readonly code: AdminErrorCode;
	readonly status?: number;

	constructor(message: string, code: AdminErrorCode, status?: number) {
		super(message);
		this.name = "AdminError";
		this.code = code;
		this.status = status;
	}
}
