import { fetchThemes } from "@/lib/api";
import { Hero3D } from "@/components/scene-3d/hero-3d";
import { StarfieldBackground } from "@/components/scene-3d/starfield-background";
import { SnapScroll } from "@/components/sections/snap-scroll";
import { ThemeFadeOut } from "@/components/sections/theme-fade-out";
import { ReportSection } from "@/components/sections/report-section";
import { AssistantSection } from "@/components/sections/assistant-section";
import { SignalsSection } from "@/components/sections/signals-section";
import { EvidenceChainSection } from "@/components/sections/evidence-chain-section";

export default async function HomePage() {
  let themes;
  try {
    themes = await fetchThemes();
  } catch {
    themes = null;
  }

  return (
    <div className="relative left-1/2 -translate-x-1/2 w-screen min-h-screen bg-[#020208] text-white overflow-x-hidden -mt-6 -mb-6">
      {/* 全局固定星空背景 */}
      <StarfieldBackground />

      {/* 区块吸附滚动控制器 */}
      <SnapScroll />

      {/* 内容滚动层：三个全屏区块 */}
      <div className="relative z-10 w-full">
        {/* 区块 1：主题星系（3D 球体，透明背景，滚动渐隐） */}
        <section id="section-themes" className="min-h-screen">
          <ThemeFadeOut>
            <Hero3D themes={themes ?? []} />
          </ThemeFadeOut>
        </section>

        {/* 区块 2：每日复盘（深色玻璃卡片，子模块依次弹入） */}
        <section id="section-report" className="relative z-10 min-h-screen flex items-center">
          <ReportSection />
        </section>

        <section id="section-assistant" className="relative z-10 min-h-screen flex items-center">
          <AssistantSection />
        </section>

        {/* 区块 3：信号中心（深色玻璃卡片，子模块依次弹入） */}
        <section id="section-signals" className="relative z-10 min-h-screen flex items-center">
          <SignalsSection />
        </section>

        <section id="section-evidence-chain" className="relative z-10 min-h-screen flex items-center">
          <EvidenceChainSection />
        </section>
      </div>
    </div>
  );
}
