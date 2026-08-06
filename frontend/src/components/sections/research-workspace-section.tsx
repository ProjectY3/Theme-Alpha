import { SignalsSection } from "./signals-section";
import { EvidenceChainSection } from "./evidence-chain-section";

export function ResearchWorkspaceSection() {
  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-20 text-white">
      <SignalsSection />
      <EvidenceChainSection />
    </div>
  );
}
