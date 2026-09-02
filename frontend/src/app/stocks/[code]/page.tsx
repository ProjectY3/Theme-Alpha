import { Suspense } from "react";
import { EvidenceSuspenseFallback } from "@/components/research-evidence/evidence-suspense-fallback";
import { StockEvidenceClient } from "@/components/research-evidence/stock-evidence-client";
export default async function StockEvidencePage({ params }: {
    params: Promise<{
        code: string;
    }>;
}) {
    const { code } = await params;
    return <Suspense fallback={<EvidenceSuspenseFallback />}><StockEvidenceClient code={code}/></Suspense>;
}
