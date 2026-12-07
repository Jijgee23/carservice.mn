import Link from "next/link";
import { CarIcon, WrenchIcon } from "./landing-icons";

/* Landing-ийн хамгийн эхэнд байрлах, хоёр төрлийн хэрэглэгчийг (ажилтан/
   үйлчлүүлэгч) зөв нэвтрэх хуудас руу нь чиглүүлэх нарийхан мөр. */
export function RoleLoginBar() {
  return (
    <div className="relative border-b border-[var(--oc-line2)] bg-[var(--oc-panel)]">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-0.5 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 sm:gap-x-3 text-xs sm:text-sm font-plex-mono text-[var(--oc-muted3)]">
        <Link
          href="/page/login"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full hover:text-[var(--oc-accent-text)] transition-colors [&>svg]:w-3.5 [&>svg]:h-3.5"
        >
          <WrenchIcon />
          <span className="sm:hidden">Ажилтнаар</span>
          <span className="hidden sm:inline">Засварын газрын ажилтнаар нэвтрэх</span>
        </Link>
        <span aria-hidden="true" className="text-[var(--oc-line)]">|</span>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full hover:text-[var(--oc-accent-text)] transition-colors [&>svg]:w-3.5 [&>svg]:h-3.5"
        >
          <CarIcon />
          <span className="sm:hidden">Хэрэглэгчээр</span>
          <span className="hidden sm:inline">Хэрэглэгчээр нэвтрэх</span>
        </Link>
      </div>
    </div>
  );
}
