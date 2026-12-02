import messengerLogo from "../assets/platforms/messenger.svg";
import zaloLogo from "../assets/platforms/zalo.svg";
import { ChatBubbles, ChevronRight } from "../icons";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";

const previewOptics = {
  borderColor: "#ffffff",
  borderAlpha: 0.8,
  refraction: 0.85,
  dark: { tint: 0.8, borderAlpha: 0.3 },
};

export function WelcomePane({ onSignIn }: { onSignIn: () => void }) {
  return (
    <section className="welcome-pane" aria-labelledby="welcome-title">
      <div className="welcome-hero">
        <div className="welcome-copy">
          <div className="welcome-brand">
            <span className="welcome-brand-mark" aria-hidden="true" />
            Hinbox
          </div>
          <h1 id="welcome-title">
            Mọi cuộc trò chuyện, <span>một không gian.</span>
          </h1>
          <p>
            Đăng nhập Messenger hoặc Zalo để nhận và trả lời tin nhắn trong cùng
            một hộp thư.
          </p>
          <GlassButton
            material="clear"
            size="lg"
            icon={<ChevronRight aria-hidden="true" />}
            className="welcome-action mt-6 max-w-full"
            onClick={onSignIn}
          >
            <span className="min-w-0 whitespace-normal text-left">
              Đăng nhập tài khoản
            </span>
          </GlassButton>
        </div>
        <div className="welcome-preview" aria-hidden="true">
          <div className="welcome-preview-orbit" />
          <GlassCard
            className="welcome-preview-card rounded-[24px]"
            optics={previewOptics}
            tint={0.68}
            blur={5}
          >
            <div className="welcome-preview-header">
              <ChatBubbles size={20} />
              <span />
            </div>
            {[messengerLogo, zaloLogo].map((logo) => (
              <div className="welcome-preview-row" key={logo}>
                <img src={logo} alt="" width={24} height={24} />
                <div className="welcome-preview-lines">
                  <span />
                  <span />
                </div>
                <span className="welcome-preview-dot" />
              </div>
            ))}
          </GlassCard>
        </div>
      </div>
    </section>
  );
}
