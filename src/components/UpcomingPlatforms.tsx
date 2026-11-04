import gmail from "../assets/platforms/gmail.svg";
import wechat from "../assets/platforms/wechat.svg";
import instagram from "../assets/platforms/instagram.svg";
import whatsapp from "../assets/platforms/whatsapp.svg";
import threads from "../assets/platforms/threads.svg";
import { PlatformCard, secondaryButton } from "./PlatformCard";

const platforms = [
  { name: "Gmail", logo: gmail },
  { name: "WeChat", logo: wechat },
  { name: "Instagram", logo: instagram },
  { name: "WhatsApp", logo: whatsapp },
  { name: "Threads", logo: threads },
];
export function UpcomingPlatforms() {
  return platforms.map(({ name, logo }) => (
    <PlatformCard key={name} name={name} logo={logo} status="Đang phát triển">
      <button type="button" disabled className={`${secondaryButton} w-full`}>
        Đang phát triển
      </button>
    </PlatformCard>
  ));
}
