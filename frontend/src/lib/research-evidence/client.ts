import { resolveApiBaseUrl } from "../api-base";
import { decodeEvidenceError, decodeEvidenceResponse, EvidenceContractError, type EvidenceResponse, } from "./contract";
export interface EvidenceRequest {
    theme: string;
    date?: string;
    code?: string;
    signal?: AbortSignal;
}
export class EvidenceClientError extends Error {
    constructor(public status: number, public detail: {
        code: string;
        message: string;
        retryable: boolean;
        request_id: string;
    }) { super(detail.message); }
    get canRetry() { return this.detail.retryable || this.status === 0; }
}
export function buildEvidenceUrl({ theme, date, code }: Omit<EvidenceRequest, "signal">) { const url = new URL(`${resolveApiBaseUrl()}/themes/${encodeURIComponent(theme)}/evidence`); if (date)
    url.searchParams.set("date", date); if (code)
    url.searchParams.set("code", code); return url.toString(); }
function contractFailure(status: number): EvidenceClientError {
    return new EvidenceClientError(status, {
        code: "EVIDENCE_CONTRACT_INVALID",
        message: "Research evidence response did not match the expected contract",
        retryable: false,
        request_id: "client",
    });
}
export async function fetchResearchEvidence(request: EvidenceRequest, fetcher: typeof fetch = fetch): Promise<EvidenceResponse> {
    let response: Response;
    try {
        response = await fetcher(buildEvidenceUrl(request), {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: request.signal,
        });
    }
    catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
            throw error;
        throw new EvidenceClientError(0, {
            code: "NETWORK_ERROR",
            message: "Research evidence could not be reached",
            retryable: true,
            request_id: "client",
        });
    }
    const payload: unknown = await response.json().catch(() => {
        throw new EvidenceClientError(response.status, {
            code: "INVALID_RESPONSE",
            message: "Research evidence response was invalid",
            retryable: false,
            request_id: "client",
        });
    });
    try {
        if (!response.ok) {
            const decoded = decodeEvidenceError(payload);
            throw new EvidenceClientError(response.status, decoded.error);
        }
        return decodeEvidenceResponse(payload);
    }
    catch (error) {
        if (error instanceof EvidenceClientError)
            throw error;
        if (error instanceof EvidenceContractError)
            throw contractFailure(response.status);
        throw error;
    }
}
